import './styles.css';
import type { ContentDoc } from '../content/types.js';
import { ApiError, AuthExpiredError, createApi, type Api, type ProfileInfo } from './api.js';
import { createAuthGate } from './authGate.js';
import { createDebug } from './debug.js';
import { detectDevice } from './device.js';
import { button, clear, h } from './dom.js';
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
import { createSpeaker, type Speaker } from './speech.js';
import { createTenFrameAddView } from './view3d/views/tenFrameAdd.js';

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
const device = detectDevice(navigator);
const api: Api = createApi('', { device });
const gate = createAuthGate({ show: (v) => showAuthExpired(root, v), reload: () => location.reload() });
const debug = createDebug({
  storage,
  loadVersion: async () => (await api.health()).version,
  getRoute: () => parseRoute(location.hash),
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
let parent: { token: string; exp: number } | null = null;
let pending: Promise<string | null> | null = null;
let cancelPin: (() => void) | null = null;
let speaker: { profileId: string; speaker: Speaker } | null = null;

const go = (r: Route): void => {
  const h2 = formatRoute(r);
  if (location.hash === h2) void render();
  else location.hash = h2;
};

function adoptParentToken(token: string, expiresInSec: number): void {
  parent = { token, exp: Date.now() + expiresInSec * 1000 - 5000 };
}

function requireParent(): Promise<string | null> {
  if (parent !== null && parent.exp > Date.now()) return Promise.resolve(parent.token);
  parent = null;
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

async function withParent<T>(fn: (token: string) => Promise<T>): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await requireParent();
    if (token === null) return null;
    try {
      return await fn(token);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && attempt === 0) {
        parent = null; // 서버를 다시 시작했거나 시간이 지났다: 한 번 더 묻는다
        continue;
      }
      throw e;
    }
  }
  return null;
}

function openAdult(profileId: string): void {
  void (async () => {
    const token = await requireParent();
    if (token === null) return;
    const close = (): void => dialog.remove();
    const dialog = h('div', { class: 'overlay', attrs: { 'data-testid': 'adult-menu' } },
      h('div', { class: 'panel center' },
        h('h2', { text: '어른 메뉴' }),
        button('부모 보기', () => { close(); go({ name: 'parent' }); }, 'big-button', { 'data-testid': 'to-parent' }),
        button('설정', () => { close(); go({ name: 'settings', profileId }); }, 'big-button', { 'data-testid': 'to-settings' }),
        button('닫기', close, 'choice'),
      ),
    );
    root.append(dialog);
  })();
}

const speakerFor = (p: ProfileInfo): Speaker => {
  if (speaker === null || speaker.profileId !== p.id) speaker = { profileId: p.id, speaker: createSpeaker({ enabled: p.settings.voice }) };
  return speaker.speaker;
};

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
  makeView: createTenFrameAddView,
  unlockSpeaker: (p) => {
    const s = speakerFor(p);
    s.unlock();
    return s;
  },
  speakerFor,
  menuShown,
  fail,
};

async function render(): Promise<void> {
  if (gate.tripped()) return;
  const gen = ++renderGen;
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
    const token = await requireParent();
    if (gen !== renderGen) return;
    if (token === null) {
      go({ name: 'profiles' });
      return;
    }
    route = parseRoute(location.hash);
  }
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
    const [c, pin, p] = await Promise.all([api.content(), api.pinStatus(), api.profiles()]);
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
