// 부모 목소리 클립 재생(L9, T24). Web Audio로 파일마다 한 번 받아 디코딩해 두고, LRU로 버퍼를 둔다.
// 팩 전체를 기기에 내려받지 않는다(§6.10): 필요한 문장만 prefetch/play 때 받는다.
import { speechKey } from '../logic/voice.js';

export interface AudioContextLike {
  readonly state?: AudioContextState | string;
  readonly destination: AudioDestinationNode;
  resume(): Promise<void>;
  decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer>;
  createBufferSource(): AudioBufferSourceNode;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer;
  /** 지금 컨텍스트를 닫고 버린다(오류 무시). 다음 사용 때 새로 만든다. 디코딩한 AudioBuffer는 새 컨텍스트에서도 쓸 수 있다. */
  reset?(): void;
}

export interface ClipPlayer {
  has(key: string): boolean;
  /** 받아 디코딩하고 재생한다. 끝나면(또는 stop되면) resolve, 받기·디코딩·재생을 못 하면 reject. */
  /** onStart는 소리가 실제로 시작되기 직전(받기·디코딩·오디오 풀기가 끝난 뒤, source.start 바로 앞)에 한 번 불린다. */
  play(key: string, onStart?: () => void): Promise<void>;
  prefetch(keys: string[]): void;
  /** 재생 중인 클립을 멈추고 기다리는 play를 끝낸다. */
  stop(): void;
  /** 첫 터치 안에서 부른다: AudioContext.resume() + 무음 버퍼 재생. */
  unlock(): void;
  /** (추가) 소리 없이 받아 디코딩만 한다. 실패하면 reject. 말하는 쪽이 "받는 중" 대기 시간을 재는 데 쓴다. */
  load?(key: string): Promise<void>;
  /** (추가) 마지막 클립 응답의 cf-cache-status(K20 확인용). 아직 없으면 null. */
  lastCacheStatus?(): string | null;
}

export interface ClipPlayerOptions {
  packId: string;
  /** speechKey → 파일 이름(GET /api/voices/:id/index의 clips) */
  index: Record<string, string>;
  fetch?: typeof fetch;
  audio?: AudioContextLike;
  /** 디코딩한 버퍼를 몇 개까지 둘지. 기본 200. */
  cacheSize?: number;
  /** 파일 받기 감시 시간(ms). 기본 15000. */
  fetchDeadlineMs?: number;
  /** 재생이 끝났다는 알림이 오지 않아도 (길이 + 이 여유) 뒤에는 끝낸다. 기본 1000. */
  deadlineSlackMs?: number;
  /** 잠긴 오디오를 풀기까지 기다리는 시간(ms). 기본 500. */
  resumeDeadlineMs?: number;
}

let lastSession = '미적용';
/** 마지막 preferPlaybackSession 결과(확인용 화면용). 아직 안 불렸으면 '미적용'. */
export const audioSessionStatus = (): string => lastSession;

/**
 * iPad 무음 모드 대응: WebKit Audio Session API의 type을 'playback'으로 지정한다(기본 'auto'/ambient는 무음 모드에서 Web Audio가 꺼진다).
 * API가 없는 브라우저는 효과 없음('없음'). 중복 호출은 무해하다. 돌려주는 값은 지정 뒤 실제 type, 못 읽으면 '오류'.
 */
export function preferPlaybackSession(nav: { audioSession?: { type: string } } | undefined = typeof navigator === 'undefined' ? undefined : (navigator as unknown as { audioSession?: { type: string } })): string {
  const session = nav?.audioSession;
  let result: string;
  if (session === undefined || session === null) {
    result = '없음';
  } else {
    try {
      if (session.type !== 'playback') session.type = 'playback';
      result = session.type;
    } catch {
      try {
        result = String(session.type);
      } catch {
        result = '오류';
      }
    }
  }
  lastSession = result;
  return result;
}

/** 필요할 때 처음 만드는 AudioContext 하나. 앱 전체가 나눠 쓴다(iOS는 제스처 안에서 resume한 것만 소리를 낸다). reset()으로 버리고 새로 만들 수 있다. */
export function createSharedAudio(): AudioContextLike {
  let ctx: AudioContext | null = null;
  const get = (): AudioContext => {
    if (ctx === null) {
      const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctor = w.AudioContext ?? w.webkitAudioContext;
      if (Ctor === undefined) throw new Error('Web Audio를 쓸 수 없다');
      preferPlaybackSession(); // 컨텍스트를 만들기 전에 지정한다(리셋 뒤 새로 만들 때도)
      ctx = new Ctor();
    }
    return ctx;
  };
  return {
    get state(): string {
      return ctx?.state ?? 'suspended';
    },
    get destination(): AudioDestinationNode {
      return get().destination;
    },
    resume: () => get().resume(),
    decodeAudioData: (d) => get().decodeAudioData(d),
    createBufferSource: () => get().createBufferSource(),
    createBuffer: (c, l, r) => get().createBuffer(c, l, r),
    reset(): void {
      const old = ctx;
      ctx = null;
      if (old === null) return;
      try {
        void old.close().catch(() => undefined);
      } catch {
        // 이미 닫혔다
      }
    },
  };
}

const withDeadline = <T>(p: Promise<T>, ms: number): Promise<T | 'deadline'> =>
  new Promise<T | 'deadline'>((resolve, reject) => {
    const watchdog = setTimeout(() => resolve('deadline'), ms);
    p.then(
      (v) => { clearTimeout(watchdog); resolve(v); },
      (e: unknown) => { clearTimeout(watchdog); reject(e instanceof Error ? e : new Error(String(e))); },
    );
  });

export function createClipPlayer(opts: ClipPlayerOptions): ClipPlayer {
  const { packId, index } = opts;
  const audio = opts.audio ?? createSharedAudio();
  const doFetch: typeof fetch = opts.fetch ?? ((...a) => fetch(...a));
  const cacheSize = Math.max(1, opts.cacheSize ?? 200);
  const fetchDeadlineMs = opts.fetchDeadlineMs ?? 15_000;
  const slackMs = opts.deadlineSlackMs ?? 1000;
  const resumeDeadlineMs = opts.resumeDeadlineMs ?? 500;

  const buffers = new Map<string, AudioBuffer>(); // 파일 이름 → 버퍼. Map의 순서가 최근 사용 순서다.
  const inflight = new Map<string, Promise<AudioBuffer>>();
  const active = new Set<() => void>(); // 재생 중인 것들의 stop
  let stopGen = 0;
  let cacheStatus: string | null = null;

  const fileOf = (key: string): string | undefined => (Object.hasOwn(index, key) ? index[key] : undefined);

  async function download(file: string): Promise<AudioBuffer> {
    const abort = new AbortController();
    const deadline = setTimeout(() => abort.abort(), fetchDeadlineMs);
    try {
      const res = await doFetch(`/api/voices/${encodeURIComponent(packId)}/clips/${file}`, { credentials: 'same-origin', signal: abort.signal });
      if (!res.ok) throw new Error(`클립 받기 실패 ${res.status}`);
      const status = res.headers.get('cf-cache-status');
      if (status !== null) cacheStatus = status;
      return await audio.decodeAudioData(await res.arrayBuffer());
    } finally {
      clearTimeout(deadline);
    }
  }

  function bufferFor(key: string): Promise<AudioBuffer> {
    const file = fileOf(key);
    if (file === undefined) return Promise.reject(new Error(`색인에 없는 문장: ${key}`));
    const hit = buffers.get(file);
    if (hit !== undefined) {
      buffers.delete(file);
      buffers.set(file, hit); // 최근 사용으로 옮긴다
      return Promise.resolve(hit);
    }
    const running = inflight.get(file);
    if (running !== undefined) return running;
    const p = download(file).then(
      (buf) => {
        inflight.delete(file);
        buffers.set(file, buf);
        while (buffers.size > cacheSize) buffers.delete(buffers.keys().next().value as string);
        return buf;
      },
      (e: unknown) => {
        inflight.delete(file); // 실패는 기억하지 않는다(다음에 다시 시도)
        throw e;
      },
    );
    inflight.set(file, p);
    return p;
  }

  async function ensureRunning(): Promise<void> {
    if (audio.state === undefined || audio.state === 'running') return; // suspended·interrupted(WebKit)는 풀어 본다
    try {
      await withDeadline(audio.resume(), resumeDeadlineMs);
    } catch {
      // 아래에서 상태로 판단한다
    }
    if (audio.state !== 'running') throw new Error('오디오가 잠겨 있다');
  }

  return {
    has: (key) => fileOf(key) !== undefined,
    async load(key): Promise<void> {
      await bufferFor(key);
    },
    lastCacheStatus: () => cacheStatus,
    async play(key, onStart): Promise<void> {
      const gen = stopGen;
      const buf = await bufferFor(key);
      if (gen !== stopGen) return;
      await ensureRunning();
      if (gen !== stopGen) return;
      await new Promise<void>((resolve) => {
        const src = audio.createBufferSource();
        src.buffer = buf;
        src.connect(audio.destination);
        let done = false;
        const finish = (): void => {
          if (done) return;
          done = true;
          clearTimeout(watchdog);
          active.delete(stopIt);
          resolve();
        };
        const stopIt = (): void => {
          try {
            src.stop();
          } catch {
            // 이미 끝났다
          }
          finish();
        };
        const watchdog = setTimeout(finish, buf.duration * 1000 + slackMs);
        src.onended = finish;
        active.add(stopIt);
        try {
          onStart?.();
          src.start(0);
        } catch (e) {
          done = true;
          clearTimeout(watchdog);
          active.delete(stopIt);
          throw e;
        }
      });
    },
    prefetch(keys): void {
      for (const key of keys) {
        const k = speechKey(key);
        if (fileOf(k) === undefined) continue;
        bufferFor(k).catch(() => undefined);
      }
    },
    stop(): void {
      stopGen += 1;
      for (const stopIt of [...active]) stopIt();
    },
    unlock(): void {
      preferPlaybackSession(); // 제스처 안에서 동기로
      try {
        void audio.resume().catch(() => undefined);
        const src = audio.createBufferSource();
        src.buffer = audio.createBuffer(1, 1, 22050);
        src.connect(audio.destination);
        src.start(0);
      } catch {
        // 오디오를 못 열면 기기 음성으로 읽는다
      }
    },
  };
}
