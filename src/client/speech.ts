// 말풍선 읽어 주기. createDeviceSpeaker = 기기 음성(Web Speech), createSpeaker = 설정에 따라 끔·기기 음성·부모 목소리 클립을 고르는 묶음.
// 한국어 음성이 없거나 꺼져 있으면 조용히 건너뛴다.
import type { RenderedLine } from '../logic/lines.js';
import { speechKey } from '../logic/voice.js';
import type { ClipPlayer } from './clipPlayer.js';
import { HIGHLIGHT_MS } from './view3d/contract.js';

export interface DeviceSpeaker {
  readonly available: boolean;
  /** speak를 부른 같은 동기 구간에서 시작한다(iOS는 사용자 제스처 안의 speak만 소리를 낸다). 앞 말을 끊지 않고 줄을 선다(브라우저가 차례로 읽는다).
   *  이 말이 끝나면(또는 제한 시간 뒤, cancel되면) resolve한다. 항상 끝난다. */
  say(line: RenderedLine): Promise<void>;
  cancel(): void;
  /** 첫 터치 안에서 부르면 이후 소리가 나도록 오디오를 연다. */
  unlock(): void;
}

export interface DeviceSpeakerOptions {
  enabled: boolean;
  synth?: SpeechSynthesis | null;
  utterance?: (text: string) => SpeechSynthesisUtterance;
  /** 음성이 끝났다는 알림이 오지 않아도 이 시간 뒤에는 say를 끝낸다. */
  maxMs?: number;
}

const isKo = (v: SpeechSynthesisVoice): boolean => v.lang.toLowerCase().replace('_', '-').startsWith('ko');

export function createDeviceSpeaker(opts: DeviceSpeakerOptions): DeviceSpeaker {
  const synth: SpeechSynthesis | null = opts.synth !== undefined ? opts.synth : typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
  const makeUtterance = opts.utterance ?? ((text: string): SpeechSynthesisUtterance => new SpeechSynthesisUtterance(text));
  const maxMs = opts.maxMs ?? 20_000;
  const pending = new Set<() => void>(); // 아직 끝나지 않은 say들(대기 중인 것 포함)

  // 음성 목록은 늦게 채워질 수 있어 부를 때마다 읽는다. localService 음성을 먼저 쓴다.
  const pickVoice = (): SpeechSynthesisVoice | null => {
    if (synth === null) return null;
    const ko = synth.getVoices().filter(isKo);
    return ko.find((v) => v.localService) ?? ko[0] ?? null;
  };

  const speaker: DeviceSpeaker = {
    get available(): boolean {
      return opts.enabled && pickVoice() !== null;
    },
    say(line): Promise<void> {
      const text = line.speech.trim();
      if (!opts.enabled || synth === null || text === '' || pickVoice() === null) return Promise.resolve();
      return new Promise<void>((resolve) => {
        let done = false;
        const finish = (): void => {
          if (done) return;
          done = true;
          clearTimeout(watchdog);
          pending.delete(finish);
          resolve();
        };
        const watchdog = setTimeout(finish, maxMs);
        try {
          pending.add(finish);
          const u = makeUtterance(text);
          u.lang = 'ko-KR';
          const v = pickVoice();
          if (v !== null) u.voice = v;
          u.onend = finish;
          u.onerror = finish;
          synth.speak(u);
        } catch {
          finish();
        }
      });
    },
    cancel(): void {
      try {
        synth?.cancel();
      } catch {
        // 무시
      }
      for (const finish of [...pending]) finish();
    },
    unlock(): void {
      if (!opts.enabled || synth === null) return;
      try {
        const u = makeUtterance(' ');
        u.lang = 'ko-KR';
        u.volume = 0;
        synth.speak(u);
      } catch {
        // 무시
      }
    },
  };
  return speaker;
}

/** 'off' | 'device' | 목소리 팩 id */
export type VoiceChoice = 'off' | 'device' | string;

export interface Speaker {
  readonly available: boolean;
  say(line: RenderedLine): Promise<void>;
  /** 같이 세기 박자: view가 i번째 강조 때 부르고 기다린다. groupStarts: 새 묶음이 시작하는 낱말 번호(그 앞에서 문장 쉼만큼 쉰다) */
  count(words: string[], groupStarts?: number[]): (i: number) => Promise<void>;
  prefetch(keys: string[]): void;
  cancel(): void;
  unlock(): void;
  lastLatencyMs(): number | null;
  lastCacheStatus(): string | null;
  /** 지금 speaker의 쉼을 바로 바꾼다(확인용 화면). 팩 모드에서만 소리에 영향이 있다. */
  setGaps(g: { sentenceGapMs?: number; wordGapMs?: number }): void;
  /** 팩 모드이고 이 문장들이 모두 팩에 있는가(확인용 화면의 "들어 보기" 표시 조건) */
  hasClips(texts: string[]): boolean;
}

export interface SpeakerOptions {
  choice: VoiceChoice;
  device: DeviceSpeaker;
  /** 팩 id를 고른 경우의 클립 재생기. 없으면(설치되지 않은 팩) 기기 음성으로 동작한다. */
  clips?: ClipPlayer | null;
  highlightMs?: number;
  /** 같이 세기 낱말 사이 쉼(기본 550ms) */
  wordGapMs?: number;
  /** 팩 모드에서 앞 클립이 끝난 뒤 다음 클립이 시작하기까지의 최소 쉼(기본 600ms). 앞 클립이 끝난 지 이미 지났으면 기다리지 않는다. */
  sentenceGapMs?: number;
  loadTimeoutMs?: number;
  now?: () => number;
}

const wait = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** p가 ms 안에 끝나면 true, 늦거나 실패하면 false. */
function arrivesWithin(p: Promise<void>, ms: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const watchdog = setTimeout(() => resolve(false), ms);
    p.then(
      () => { clearTimeout(watchdog); resolve(true); },
      () => { clearTimeout(watchdog); resolve(false); },
    );
  });
}

export function createSpeaker(opts: SpeakerOptions): Speaker {
  const { device } = opts;
  const highlightMs = opts.highlightMs ?? HIGHLIGHT_MS;
  let wordGapMs = Math.max(0, opts.wordGapMs ?? 550);
  let sentenceGapMs = Math.max(0, opts.sentenceGapMs ?? 600);
  const loadTimeoutMs = opts.loadTimeoutMs ?? 1500;
  const now = opts.now ?? ((): number => performance.now());
  const mode: 'off' | 'device' | 'pack' = opts.choice === 'off' ? 'off' : opts.choice !== 'device' && opts.clips ? 'pack' : 'device';
  const clips = mode === 'pack' ? (opts.clips as ClipPlayer) : null;

  let gen = 0; // cancel마다 올린다. 앞 문제에서 만든 박자 함수·줄 선 say가 새 문제를 방해하지 않게 한다.
  let tail: Promise<void> = Promise.resolve();
  const waiters = new Set<() => void>();
  let latency: number | null = null;
  let lastEnd: number | null = null; // 직전 클립이 끝난 때(첫 클립 앞에서는 기다리지 않는다)

  /** 직전 클립이 끝난 지 sentenceGapMs가 안 됐으면 남은 만큼만 기다린다. 마지막 클립 뒤에는 기다리지 않는다. */
  async function restBeforeClip(): Promise<void> {
    if (lastEnd === null || sentenceGapMs <= 0) return;
    const left = sentenceGapMs - (now() - lastEnd);
    if (left > 0) await wait(left);
  }

  /** 클립 재생 줄(팩 모드): 앞 일이 끝난 뒤 시작한다. cancel되면 기다리던 호출자도 모두 끝난다. */
  function enqueue(job: (g: number) => Promise<void>): Promise<void> {
    const g = gen;
    return new Promise<void>((resolve) => {
      const done = (): void => {
        waiters.delete(done);
        resolve();
      };
      waiters.add(done);
      const run = tail.then(() => (g === gen ? job(g) : undefined)).catch(() => undefined);
      tail = run;
      void run.then(done);
    });
  }

  /** 클립으로 읽고, 받기·디코딩·재생이 안 되면 기기 음성으로 읽는다. */
  async function speakClip(key: string, line: RenderedLine, g: number): Promise<void> {
    const turnAt = now(); // 이 문장 차례가 시작된 때(앞 클립을 기다린 시간·쉼은 넣지 않는다)
    const c = clips as ClipPlayer;
    try {
      await playOrFallback(c, key, line, g, turnAt);
    } finally {
      lastEnd = now();
    }
  }

  async function playOrFallback(c: ClipPlayer, key: string, line: RenderedLine, g: number, turnAt: number): Promise<void> {
    if (c.load !== undefined && !(await arrivesWithin(c.load(key), loadTimeoutMs))) {
      if (g === gen) await device.say(line);
      return;
    }
    if (g !== gen) return;
    try {
      await c.play(key, () => {
        latency = Math.round(now() - turnAt); // 받기·디코딩·오디오 풀기를 마치고 소리가 시작되기 직전까지
      });
    } catch {
      if (g === gen) await device.say(line);
    }
  }

  const speaker: Speaker = {
    get available(): boolean {
      return mode === 'off' ? false : mode === 'device' ? device.available : true;
    },
    say(line): Promise<void> {
      if (mode === 'off') return Promise.resolve();
      if (mode === 'device') return device.say(line); // 같은 동기 구간에서 부른다(iOS 제스처)
      const key = speechKey(line.speech);
      if (key === '') return Promise.resolve();
      const c = clips as ClipPlayer;
      return enqueue(async (g) => {
        if (!c.has(key)) return device.say(line);
        await restBeforeClip();
        if (g === gen) await speakClip(key, line, g);
      });
    },
    count(words, groupStarts = []): (i: number) => Promise<void> {
      const made = gen;
      // 새 묶음이 시작하기 앞의 낱말 뒤에는 낱말 쉼에 문장 쉼을 더해 쉰다(앞 칸을 다 센 뒤 쉬고 뒤 칸을 센다)
      const restAfter = (i: number): number => wordGapMs + (groupStarts.includes(i + 1) ? sentenceGapMs : 0);
      // 기기 음성은 묶음마다 따로 읽는다(한 문장으로 읽으면 묶음 사이 쉼이 들리지 않는다)
      const starts = [0, ...[...new Set(groupStarts)].filter((g) => g > 0 && g < words.length).sort((x, y) => x - y)];
      const partOf = (k: number): RenderedLine => ({ display: '', speech: words.slice(starts[k], starts[k + 1] ?? words.length).join(', '), voices: [] });
      let reading: Promise<void> = Promise.resolve();
      const keys = words.map(speechKey);
      if (mode === 'pack' && words.length > 0 && keys.every((k) => (clips as ClipPlayer).has(k))) {
        return (i) => {
          if (made !== gen) return wait(highlightMs); // 취소된 문제의 박자: 소리 없이 시간만 흐른다
          const word: RenderedLine = { display: '', speech: words[i] as string, voices: [] };
          return enqueue(async (g) => {
            if (i === 0) await restBeforeClip(); // 앞 문장 뒤 쉼. 낱말 사이는 wordGapMs만
            if (g !== gen) return;
            await speakClip(keys[i] as string, word, g);
            if (g === gen) await wait(restAfter(i));
          });
        };
      }
      return (i) => {
        const k = starts.indexOf(i);
        if (k >= 0 && mode !== 'off' && made === gen) {
          const part = partOf(k);
          reading = mode === 'device' ? device.say(part) : enqueue(() => device.say(part));
        }
        if (!groupStarts.includes(i + 1)) return wait(highlightMs);
        // 묶음 끝: 읽기가 끝나고 문장 쉼만큼 쉰 뒤에 강조가 다음 묶음으로 넘어간다
        return Promise.all([wait(highlightMs), reading]).then(() => wait(sentenceGapMs));
      };
    },
    prefetch(keys): void {
      clips?.prefetch(keys.map(speechKey));
    },
    cancel(): void {
      gen += 1;
      for (const done of [...waiters]) done();
      tail = Promise.resolve();
      if (mode === 'off') return;
      clips?.stop();
      device.cancel();
    },
    unlock(): void {
      if (mode === 'off') return;
      clips?.unlock();
      device.unlock();
    },
    setGaps(g): void {
      if (g.sentenceGapMs !== undefined) sentenceGapMs = Math.max(0, g.sentenceGapMs);
      if (g.wordGapMs !== undefined) wordGapMs = Math.max(0, g.wordGapMs);
    },
    hasClips: (texts) => clips !== null && texts.every((t) => clips.has(speechKey(t))),
    lastLatencyMs: () => latency,
    lastCacheStatus: () => clips?.lastCacheStatus?.() ?? null,
  };
  return speaker;
}
