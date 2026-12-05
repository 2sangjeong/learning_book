import './styles.css';
import type { ContentDoc } from '../content/types.js';
import { ApiError, AuthExpiredError, createApi, type Api, type ProfileInfo } from './api.js';
import { createAuthGate } from './authGate.js';
import { createDebug } from './debug.js';
import { detectDevice } from './device.js';
import { button, clear, h } from './dom.js';
import { createAudioRecovery } from './audioRecovery.js';
import { installFirstTouchUnlock } from './firstTouch.js';
import { installGestureGuards } from './gestures.js';
import { createOutbox } from './outbox.js';
import { formatRoute, parseRoute, type Route } from './router.js';
import { showAuthExpired } from './screens/authExpired.js';
import type { Ctx, Screen } from './screens/context.js';
import { mapScreen } from './screens/map.js';
import { parentScreen } from './screens/parent.js';
import { LOCKED_MESSAGE, showPinOverlay } from './screens/pinPad.js';
import { profilesScreen } from './screens/profiles.js';
import { settingsScreen } from './screens/settings.js';
import { setupScreen } from './screens/setup.js';
import { stepScreen } from './screens/step.js';
import { createSharedAudio } from './clipPlayer.js';
import { createSpeakerCache } from './speakerCache.js';
import { createDeviceSpeaker, createSpeaker, type Speaker } from './speech.js';
import { createVoiceHub } from './voiceHub.js';
import { createGapSettings } from './voiceGaps.js';
import { COUNT_WORDS } from '../logic/voice.js';
import { makeView } from './view3d/views/index.js';

/** localStorage를 쓸 수 없는 환경(일부 사생활 보호 모드)에서는 메모리 저장소로 대신한다. */
function pickStorage(): Storage {
  try {
    const k = 'mb.probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    const m = new Map<string, string>();
    return {
      get length() { return m.size; },
      clear: () => m.clear(),
      getItem: (k) => m.get(k) ?? null,
      key: (i) => [...m.keys()][i] ?? null,
      removeItem: (k) => { m.delete(k); },
      setItem: (k, v) => { m.set(k, v); },
    };
  }
}

const rootEl = document.getElementById('app');
if (rootEl === null) throw new Error('#app 없음');
const root: HTMLElement = rootEl;

const storage = pickStorage();
let lastSpeaker: Speaker | null = null; // 확인용 화면이 마지막 지연·캐시 상태를 읽는다
const device = detectDevice(navigator);
const api: Api = createApi('', { device });
const gate = createAuthGate({ show: (v) => showAuthExpired(root, v), reload: () => location.reload() });
const gaps = createGapSettings(storage);
// 확인용 화면의 "들어 보기": 팩에 있는 문장 둘과 하나~다섯 세기를 지금 쉼 값으로 읽는다.
const PREVIEW_LINES = ['모두 몇 개일까?', '같이 세어 볼까?'];
const PREVIEW_COUNT = COUNT_WORDS.slice(0, 5);
/** 지금 화면(지도·단계)의 아이 speaker. 지도에서는 아직 만들어지지 않았을 수 있어 여기서 만든다(같은 선택이면 캐시를 쓴다). */
function previewSpeaker(): Speaker | null {
  const route = parseRoute(location.hash);
  if (route.name !== 'map' && route.name !== 'step') return null;
  const p = profiles.find((x) => x.id === route.profileId);
  return p === undefined ? null : speakerFor(p);
}
const previewReady = (): boolean => previewSpeaker()?.hasClips([...PREVIEW_LINES, ...PREVIEW_COUNT]) ?? false;
const debug = createDebug({
  gaps,
  preview: {
    available: previewReady,
    play(): void {
      const sp = previewSpeaker();
      if (sp === null || !sp.hasClips([...PREVIEW_LINES, ...PREVIEW_COUNT])) return;
      sp.cancel();
      for (const speech of PREVIEW_LINES) void sp.say({ display: speech, speech, voices: [] });
      const beat = sp.count([...PREVIEW_COUNT]);
      void (async () => {
        for (let i = 0; i < PREVIEW_COUNT.length; i++) await beat(i);
      })();
    },
  },
  storage,
  loadVersion: async () => (await api.health()).version,
  getRoute: () => parseRoute(location.hash),
  voiceStats: () => ({ latencyMs: lastSpeaker?.lastLatencyMs() ?? null, cacheStatus: lastSpeaker?.lastCacheStatus() ?? null }),
});
const outbox = createOutbox(storage, async (evs, profileId) => {
  await api.postEvents(profileId, evs);
}, { onAuthExpired: () => gate.trip() });
{
  const rawPush = outbox.push;
  outbox.push = (ev, p): void => {
    debug.logEvent(ev);
    rawPush(ev, p);
  };
}
installGestureGuards(document);
setInterval(() => void outbox.tick(), 15_000);
window.addEventListener('online', () => void outbox.flush());

let content: ContentDoc;
let profiles: ProfileInfo[] = [];
let needsSetup = false;
let screen: Screen = {};
let renderGen = 0;
let menuReported = false;
// 어른 PIN으로 받은 토큰. 한 화면 안에서만 쓴다(화면이 바뀌면 render가 지운다). 다른 행동으로 넘어가면 PIN을 다시 묻는다.
let parent: { token: string; exp: number } | null = null;
// 어른 메뉴에서 "부모 보기"·"설정"으로 곧바로 넘어갈 때만 쓰는 한 번짜리 토큰(그 PIN이 바로 그 진입의 PIN이다).
let handoff: { token: string; exp: number } | null = null;
let scoped = false; // 지금 화면이 어른 화면(부모 보기·설정·첫 설정)이라 토큰을 화면이 열려 있는 동안 쓴다
let pending: Promise<string | null> | null = null;
let cancelPin: (() => void) | null = null;

const go = (r: Route): void => {
  const h2 = formatRoute(r);
  if (location.hash === h2) void render();
  else location.hash = h2;
};

function adoptParentToken(token: string, expiresInSec: number): void {
  parent = { token, exp: Date.now() + expiresInSec * 1000 - 5000 };
}

const fresh = (t: { exp: number } | null): boolean => t !== null && t.exp > Date.now();

/** 항상 PIN 패드를 띄운다(앞선 PIN을 재사용하지 않는다). */
function requireParent(): Promise<string | null> {
  pending ??= new Promise<string | null>((resolve) => {
    const finish = (t: string | null): void => {
      overlay.close();
      pending = null;
      cancelPin = null;
      resolve(t);
    };
    cancelPin = () => finish(null);
    const overlay = showPinOverlay(root, {
      title: '어른 PIN을 눌러 주세요',
      onCancel: () => finish(null),
      onComplete: async (pin) => {
        try {
          const r = await api.pinVerify(pin);
          adoptParentToken(r.token, r.expiresInSec);
          finish(r.token);
          return null;
        } catch (e) {
          if (e instanceof ApiError && e.status === 423) return LOCKED_MESSAGE;
          if (e instanceof ApiError && e.status === 401) {
            const left = (e.body as { remaining?: number } | null)?.remaining;
            return left === undefined ? '다시 해 주세요' : `다시 해 주세요 (${left}번 남았어요)`;
          }
          if (e instanceof AuthExpiredError) {
            gate.trip();
            finish(null);
            return null;
          }
          return '연결이 안 돼요';
        }
      },
    });
  });
  return pending;
}

/** 어른 화면 안에서는 그 화면의 토큰을 쓰고, 그 밖(이해했어요 등)은 매번 PIN을 물어 한 번만 쓰고 버린다. */
async function withParent<T>(fn: (token: string) => Promise<T>): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = scoped && fresh(parent) ? (parent as { token: string }).token : await requireParent();
    if (token === null) return null;
    try {
      return await fn(token);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && attempt === 0) {
        parent = null; // 서버를 다시 시작했거나 시간이 지났다: 한 번 더 묻는다
        continue;
      }
      throw e;
    } finally {
      if (!scoped) parent = null;
    }
  }
  return null;
}

function openAdult(profileId: string): void {
  void (async () => {
    const token = await requireParent();
    if (token === null) return;
    handoff = parent;
    parent = null;
    const close = (keep = false): void => {
      dialog.remove();
      if (!keep) handoff = null;
    };
    const dialog = h('div', { class: 'overlay', attrs: { 'data-testid': 'adult-menu' } },
      h('div', { class: 'panel center' },
        h('h2', { text: '어른 메뉴' }),
        button('부모 보기', () => { close(true); go({ name: 'parent' }); }, 'big-button', { 'data-testid': 'to-parent' }),
        button('설정', () => { close(true); go({ name: 'settings', profileId }); }, 'big-button', { 'data-testid': 'to-settings' }),
        button('닫기', () => close(), 'choice'),
      ),
    );
    root.append(dialog);
  })();
}

// 기기 음성과 앱 오디오는 앱 전체에서 하나씩 쓴다(iOS는 첫 터치 안에서 연 것만 소리를 낸다).
const deviceVoice = createDeviceSpeaker({ enabled: true });
const sharedAudio = createSharedAudio();
const voices = createVoiceHub({ api, audio: sharedAudio });
const makeSpeaker = createSpeakerCache(
  (choice) => createSpeaker({ choice, device: deviceVoice, clips: voices.clipsFor(choice), ...gaps.get() }),
  (voice) => voices.effective(voice),
);
gaps.subscribe((g) => lastSpeaker?.setGaps(g)); // 확인용 화면에서 바꾸면 지금 speaker에 바로 반영
const speakerFor = (p: ProfileInfo): Speaker => {
  lastSpeaker = makeSpeaker(p);
  return lastSpeaker;
};
/** 첫 터치·목소리 고르기 터치 안에서 동기로 부른다: 앱 오디오와 기기 음성을 연다(끔이면 기기 음성은 건드리지 않는다). */
function unlockVoice(voice: string): void {
  voices.unlock();
  if (voice !== 'off') deviceVoice.unlock();
}
const ENSURE_MS = 1500;
// 새로고침·탭 복원 뒤에는 아이 고르기 터치가 없으므로, 첫 터치 안에서 지금 화면의 아이 설정에 맞게 오디오를 연다.
// 잠자기에서 깨어난 뒤에는 첫 터치 안에서 앱 오디오를 새로 만들고 기기 음성 큐를 비운 뒤 연다(T24 후속 b).
const recovery = createAudioRecovery({
  audio: sharedAudio,
  device: deviceVoice,
  unlock: () => {
    const route = parseRoute(location.hash);
    const id = route.name === 'map' || route.name === 'step' ? route.profileId : undefined;
    unlockVoice(profiles.find((p) => p.id === id)?.settings.voice ?? 'device');
  },
  currentSpeaker: () => lastSpeaker,
});
installFirstTouchUnlock(document, recovery.unlock, { win: window, onWake: recovery.onWake });

function menuShown(): void {
  if (menuReported) return;
  menuReported = true;
  const ms = Math.round(performance.now());
  debug.setMsToMenu(ms);
  void api.perf({ msToMenu: ms, device, ts: new Date().toISOString() }).catch(() => {});
}

function fail(e: unknown, retry: () => void): void {
  if (e instanceof AuthExpiredError) return gate.trip();
  clear(root);
  root.append(
    h('main', { class: 'screen center', attrs: { 'data-screen': 'offline' } },
      h('h1', { text: '연결이 안 돼요' }),
      h('p', { text: '조금 있다가 다시 해 봐요' }),
      button('다시 해 보기', retry, 'big-button'),
    ),
  );
}

async function refreshProfiles(): Promise<void> {
  profiles = await api.profiles();
  ctx.profiles = profiles;
  needsSetup = profiles.length === 0;
}

const ctx: Ctx = {
  api,
  root,
  get content() { return content; },
  profiles,
  refreshProfiles,
  go,
  requireParent,
  withParent,
  adoptParentToken,
  openAdult,
  outbox,
  device,
  gate,
  debug,
  makeView,
  voices,
  unlockVoice,
  unlockSpeaker: (p) => unlockVoice(p.settings.voice),
  speakerFor,
  menuShown,
  fail,
};

async function render(): Promise<void> {
  if (gate.tripped()) return;
  const gen = ++renderGen;
  const hand = handoff;
  handoff = null;
  scoped = false;
  parent = null; // 화면을 떠나면 어른 토큰을 버린다
  screen.unmount?.();
  screen = {};
  cancelPin?.(); // 화면이 바뀌면 열려 있던 PIN 패드는 닫힌 것으로 본다
  root.querySelectorAll('.overlay').forEach((o) => o.remove());
  let route = parseRoute(location.hash);
  if (needsSetup && route.name !== 'setup') {
    go({ name: 'setup' });
    return;
  }
  if (route.name === 'parent' || route.name === 'settings') {
    clear(root); // PIN을 확인하기 전에는 어른 화면의 내용을 만들지 않는다
    const token = fresh(hand) ? (hand as { token: string }).token : await requireParent();
    if (gen !== renderGen) return;
    if (token === null) {
      go({ name: 'profiles' });
      return;
    }
    parent = { token, exp: fresh(hand) ? (hand as { exp: number }).exp : Date.now() + 590_000 };
    route = parseRoute(location.hash);
  }
  if (route.name === 'map' || route.name === 'step') {
    // 부모 목소리 팩이면 색인을 먼저 받아 둔다(못 받으면 기기 음성). 단계 화면은 말하기 도구를 한 번만 잡는다.
    const voice = profiles.find((p) => p.id === route.profileId)?.settings.voice;
    if (voice !== undefined) await voices.ensureWithin(voice, ENSURE_MS); // 색인이 늦으면 기기 음성으로 먼저 열고, 도착하면 다음 화면부터 팩
    if (gen !== renderGen) return;
  }
  scoped = route.name === 'parent' || route.name === 'settings' || route.name === 'setup';
  switch (route.name) {
    case 'setup': screen = setupScreen(ctx); break;
    case 'profiles': screen = profilesScreen(ctx); break;
    case 'map': screen = mapScreen(ctx, route.profileId); break;
    case 'step': screen = stepScreen(ctx, route.profileId, route.stepId, route.explain); break;
    case 'parent': screen = parentScreen(ctx); break;
    case 'settings': screen = settingsScreen(ctx, route.profileId); break;
  }
}

async function boot(): Promise<void> {
  debug.mount(document.body);
  try {
    const [c, pin, p] = await Promise.all([api.content(), api.pinStatus(), api.profiles(), voices.refresh()]);
    content = c;
    profiles = p;
    ctx.profiles = p;
    needsSetup = !pin.set || p.length === 0;
  } catch (e) {
    fail(e, () => location.reload());
    return;
  }
  window.addEventListener('hashchange', () => void render());
  await render();
}

void boot();
