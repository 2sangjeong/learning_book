// 이벤트 보관함(L9). 기기에 쌓았다가 연결되면 보내고, 200을 받은 묶음만 지운다. 서버는 eventId로 중복을 무시한다.
import type { Event } from '../logic/events.js';
import { ApiError, AuthExpiredError } from './api.js';

export const OUTBOX_KEY = 'outbox.v1';
const CHUNK = 100; // 서버는 한 번에 100개까지 받는다
const MAX_BACKOFF_MS = 60_000;

interface Entry {
  /** 이 이벤트가 속한 아이. 서버 주소에는 있지만 Event에는 없다. */
  p: string;
  ev: Event;
}

export interface OutboxOptions {
  maxEvents?: number;
  now?: () => number;
  /** false면 push가 보내기를 시작하지 않는다(시험용). 기본 true. */
  autoFlush?: boolean;
  onAuthExpired?: () => void;
  /** 서버가 요청 자체를 거절(인증 외 4xx)해 버린 묶음. console.warn(내용 없이 개수·응답만)에 더해 부른다. */
  onDropped?: (events: Event[], status: number, profileId: string) => void;
}

/**
 * 같은 요청을 다시 보내도 영영 받아 주지 않는 응답인가. 우리 서버의 JSON 응답(body 있음)일 때만 센다:
 * JSON이 아닌 4xx(body null)는 프록시·호스팅 설정 중의 HTML 페이지일 수 있어 남겨 두고 다시 시도한다. 인증(401·403)은 로그인이 돌아오면 받아 주고,
 * 408(시간 초과)·429(요청 제한)는 일시적이라 기다렸다 다시 보낸다. 그 밖의 4xx(없는 아이 404, 잘못된 요청 400 등)는 버린다.
 */
function isPermanentRejection(e: unknown): e is ApiError {
  return e instanceof ApiError && e.body !== null && e.status >= 400 && e.status < 500 && ![401, 403, 408, 429].includes(e.status);
}

export interface Outbox {
  push(ev: Event, profileId: string): void;
  /** 백오프와 상관없이 지금 보낸다. 실패해도 던지지 않는다. */
  flush(): Promise<void>;
  /** 백오프가 지났을 때만 보낸다(15초마다 부른다). */
  tick(): Promise<void>;
  size(): number;
}

function load(storage: Storage): Entry[] {
  try {
    const raw: unknown = JSON.parse(storage.getItem(OUTBOX_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((e): e is Entry => e !== null && typeof e === 'object' && typeof (e as Entry).p === 'string' && typeof (e as Entry).ev === 'object' && (e as Entry).ev !== null);
  } catch {
    return [];
  }
}

export function createOutbox(
  storage: Storage,
  send: (evs: Event[], profileId: string) => Promise<void>,
  opts: OutboxOptions = {},
): Outbox {
  const maxEvents = opts.maxEvents ?? 5000;
  const now = opts.now ?? ((): number => Date.now());
  const onDropped = (evs: Event[], status: number, profileId: string): void => {
    console.warn(`보관함: 서버가 거절해 이벤트 ${evs.length}개를 버렸습니다(응답 ${status}, 아이 ${profileId})`);
    opts.onDropped?.(evs, status, profileId);
  };
  const autoFlush = opts.autoFlush ?? true;
  let queue = load(storage);
  let failures = 0;
  let nextAt = 0;
  let inFlight: Promise<void> | null = null;

  const save = (): void => {
    try {
      storage.setItem(OUTBOX_KEY, JSON.stringify(queue));
    } catch {
      // 저장소가 가득 차도 메모리에서 계속 보낸다.
    }
  };

  const trim = (): void => {
    while (queue.length > maxEvents) {
      const i = queue.findIndex((e) => e.ev.type === 'drag_drop');
      queue.splice(i === -1 ? 0 : i, 1);
    }
  };

  async function run(): Promise<void> {
    while (queue.length > 0) {
      const p = (queue[0] as Entry).p;
      const chunk: Entry[] = [];
      for (const e of queue) {
        if (e.p !== p || chunk.length >= CHUNK) break;
        chunk.push(e);
      }
      try {
        await send(chunk.map((e) => e.ev), p);
      } catch (e) {
        if (isPermanentRejection(e)) {
          // 맨 앞 묶음이 영영 거절되면 뒤의 이벤트까지 막힌다. 그 묶음만 버리고(기록) 다음으로 간다. 실패(백오프)로 세지 않는다.
          onDropped(chunk.map((c) => c.ev), e.status, p);
          const dropSet = new Set(chunk);
          queue = queue.filter((q) => !dropSet.has(q));
          save();
          continue;
        }
        failures += 1;
        nextAt = now() + Math.min(MAX_BACKOFF_MS, 1000 * 2 ** (failures - 1));
        if (e instanceof AuthExpiredError) opts.onAuthExpired?.();
        return;
      }
      const sentSet = new Set(chunk);
      queue = queue.filter((e) => !sentSet.has(e));
      failures = 0;
      nextAt = 0;
      save();
    }
  }

  const flush = (): Promise<void> => {
    inFlight ??= run().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
  const tick = async (): Promise<void> => {
    if (now() >= nextAt) await flush();
  };

  return {
    push(ev, profileId): void {
      queue.push({ p: profileId, ev });
      trim();
      save();
      if (autoFlush) void tick();
    },
    flush,
    tick,
    size: () => queue.length,
  };
}
