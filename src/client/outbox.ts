// 이벤트 보관함(L9). 기기에 쌓았다가 연결되면 보내고, 200을 받은 묶음만 지운다. 서버는 eventId로 중복을 무시한다.
import type { Event } from '../logic/events.js';
import { AuthExpiredError } from './api.js';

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
