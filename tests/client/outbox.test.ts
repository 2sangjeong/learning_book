import { expect, test, vi } from 'vitest';
import { ApiError, AuthExpiredError } from '../../src/client/api.js';
import { createOutbox } from '../../src/client/outbox.js';
import type { Event } from '../../src/logic/events.js';

function memStorage(): Storage {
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
const ev = (id: string, type: Event['type'] = 'answer'): Event => ({ eventId: id, ts: '2026-12-10T10:00:00.000Z', device: 'ipad', stepId: 'math.b2.s2', type });

test('outbox: send 실패 2번 후 성공 → 이벤트마다 정확히 1번 전달, 순서 유지', async () => {
  const delivered: string[] = [];
  let calls = 0;
  const send = vi.fn(async (evs: Event[]) => {
    calls += 1;
    if (calls <= 2) throw new Error('offline');
    delivered.push(...evs.map((e) => e.eventId));
  });
  const box = createOutbox(memStorage(), send, { autoFlush: false });
  for (const id of ['a', 'b', 'c']) box.push(ev(id), 'kid1');
  await box.flush();
  await box.flush();
  expect(box.size()).toBe(3); // 실패하는 동안 아무것도 지우지 않는다
  await box.flush();
  expect(delivered).toEqual(['a', 'b', 'c']);
  expect(box.size()).toBe(0);
  await box.flush();
  expect(send).toHaveBeenCalledTimes(3); // 비어 있으면 보내지 않는다
});

test('outbox: 새 인스턴스(새로고침)도 남은 이벤트를 보낸다', async () => {
  const storage = memStorage();
  const down = createOutbox(storage, async () => { throw new Error('offline'); }, { autoFlush: false });
  down.push(ev('a'), 'kid1');
  down.push(ev('b'), 'kid1');
  await down.flush();
  const sent: Array<[string[], string]> = [];
  const reloaded = createOutbox(storage, async (evs, p) => { sent.push([evs.map((e) => e.eventId), p]); }, { autoFlush: false });
  expect(reloaded.size()).toBe(2);
  await reloaded.flush();
  expect(sent).toEqual([[['a', 'b'], 'kid1']]);
  expect(createOutbox(storage, async () => {}, { autoFlush: false }).size()).toBe(0);
});

test('outbox: 아이마다 따로 보내고 100개씩 끊어 보낸다(성공한 묶음만 지운다)', async () => {
  const batches: Array<[number, string]> = [];
  let fail = false;
  const box = createOutbox(memStorage(), async (evs, p) => {
    if (fail && batches.length === 1) throw new Error('끊김');
    batches.push([evs.length, p]);
  }, { autoFlush: false });
  for (let i = 0; i < 250; i++) box.push(ev('k1-' + i), 'kid1');
  box.push(ev('k2-0'), 'kid2');
  fail = true;
  await box.flush();
  expect(batches).toEqual([[100, 'kid1']]);
  expect(box.size()).toBe(151); // 첫 묶음만 지워졌다
  fail = false;
  await box.flush();
  expect(batches).toEqual([[100, 'kid1'], [100, 'kid1'], [50, 'kid1'], [1, 'kid2']]);
  expect(box.size()).toBe(0);
});

test('outbox: maxEvents 넘으면 가장 오래된 drag_drop부터 버린다', () => {
  const storage = memStorage();
  const box = createOutbox(storage, async () => {}, { autoFlush: false, maxEvents: 3 });
  box.push(ev('d1', 'drag_drop'), 'k');
  box.push(ev('d2', 'drag_drop'), 'k');
  box.push(ev('a1', 'answer'), 'k');
  box.push(ev('a2', 'answer'), 'k');
  expect(box.size()).toBe(3);
  box.push(ev('a3', 'answer'), 'k');
  expect(box.size()).toBe(3);
  const stored = JSON.parse(storage.getItem('outbox.v1') ?? '[]') as Array<{ ev: Event }>;
  expect(stored.map((s) => s.ev.eventId)).toEqual(['a1', 'a2', 'a3']);
});

test('outbox: AuthExpiredError면 이벤트를 지우지 않고 알린다', async () => {
  const onAuthExpired = vi.fn();
  const box = createOutbox(memStorage(), async () => { throw new AuthExpiredError(); }, { autoFlush: false, onAuthExpired });
  box.push(ev('a'), 'kid1');
  await box.flush();
  expect(onAuthExpired).toHaveBeenCalledTimes(1);
  expect(box.size()).toBe(1);
});

test('outbox: 실패하면 지수 백오프(최대 60초), tick은 백오프가 지난 뒤에만 보낸다', async () => {
  let t = 0;
  const send = vi.fn(async () => { throw new Error('offline'); });
  const box = createOutbox(memStorage(), send, { autoFlush: false, now: () => t });
  box.push(ev('a'), 'k');
  await box.tick(); // 첫 시도
  expect(send).toHaveBeenCalledTimes(1);
  await box.tick(); // 같은 시각 → 백오프 중
  expect(send).toHaveBeenCalledTimes(1);
  t = 1_000;
  await box.tick(); // 1초 뒤 재시도, 다음 대기 2초
  expect(send).toHaveBeenCalledTimes(2);
  t = 2_500;
  await box.tick();
  expect(send).toHaveBeenCalledTimes(2);
  t = 3_000;
  await box.tick();
  expect(send).toHaveBeenCalledTimes(3);
  for (let i = 0; i < 10; i++) { t += 70_000; await box.tick(); }
  const calls = send.mock.calls.length;
  t += 59_000; // 최대 대기 60초
  await box.tick();
  expect(send.mock.calls.length).toBe(calls);
  t += 1_000;
  await box.tick();
  expect(send.mock.calls.length).toBe(calls + 1);
});

test('outbox: push하면 바로 한 번 보낸다(autoFlush 기본)', async () => {
  const send = vi.fn(async () => {});
  const box = createOutbox(memStorage(), send);
  box.push(ev('a'), 'k');
  await box.flush();
  expect(send).toHaveBeenCalledTimes(1);
  expect(box.size()).toBe(0);
});

test('outbox: 저장소가 가득 차도 메모리에서 계속 보낸다', async () => {
  const s = memStorage();
  s.setItem = () => { throw new Error('quota'); };
  const sent: string[] = [];
  const box = createOutbox(s, async (evs) => { sent.push(...evs.map((e) => e.eventId)); }, { autoFlush: false });
  box.push(ev('a'), 'k');
  await box.flush();
  expect(sent).toEqual(['a']);
});

test('outbox: 깨진 저장 내용은 비어 있는 것으로 본다', () => {
  const s = memStorage();
  s.setItem('outbox.v1', '{깨짐');
  expect(createOutbox(s, async () => {}, { autoFlush: false }).size()).toBe(0);
  s.setItem('outbox.v1', JSON.stringify([{ p: 'k', ev: ev('a') }, { nope: 1 }]));
  expect(createOutbox(s, async () => {}, { autoFlush: false }).size()).toBe(1);
});

test('outbox: 인증 외 4xx 응답은 그 묶음을 버리고 기록한 뒤 다음 묶음으로 진행한다', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const storage = memStorage();
  const sent: Array<[string[], string]> = [];
  const dropped: Array<[string[], number, string]> = [];
  const send = vi.fn(async (evs: Event[], p: string) => {
    if (p === 'gone') throw new ApiError(404, { error: '찾을 수 없습니다' });
    sent.push([evs.map((e) => e.eventId), p]);
  });
  const box = createOutbox(storage, send, { autoFlush: false, onDropped: (evs, status, p) => dropped.push([evs.map((e) => e.eventId), status, p]) });
  box.push(ev('a'), 'gone');
  box.push(ev('b'), 'gone');
  box.push(ev('c'), 'kid1');
  await box.flush();
  expect(sent).toEqual([[['c'], 'kid1']]); // 막히지 않고 뒤의 이벤트가 나간다
  expect(dropped).toEqual([[['a', 'b'], 404, 'gone']]);
  expect(box.size()).toBe(0);
  expect(createOutbox(storage, async () => {}, { autoFlush: false }).size()).toBe(0); // 저장소에서도 지워졌다
  // 버린 일은 실패(백오프)로 세지 않는다: 바로 다음 push가 곧장 나간다
  box.push(ev('d'), 'kid1');
  await box.flush();
  expect(sent.at(-1)).toEqual([['d'], 'kid1']);
  vi.restoreAllMocks();
});

test('outbox: 버릴 때 기본 기록은 console.warn(이벤트 수·상태·아이 id, 내용은 없음)', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const box = createOutbox(memStorage(), async () => { throw new ApiError(400, { error: '잘못된 요청' }); }, { autoFlush: false });
    box.push(ev('a'), 'kid1');
    await box.flush();
    expect(box.size()).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/1.*400/);
  } finally {
    warn.mockRestore();
  }
});

test.each([401, 403, 408, 429, 500, 502])('outbox: %i 응답은 버리지 않고 남겨 둔 채 백오프한다', async (status) => {
  const dropped = vi.fn();
  const box = createOutbox(memStorage(), async () => { throw new ApiError(status, null); }, { autoFlush: false, onDropped: dropped });
  box.push(ev('a'), 'kid1');
  await box.flush();
  expect(box.size()).toBe(1);
  expect(dropped).not.toHaveBeenCalled();
});

test.each([404, 400, 410])('outbox: JSON이 아닌 %i 응답(body null: 프록시·호스팅 설정 중의 HTML 페이지 등)은 우리 서버의 거절이 아니므로 남겨 두고 백오프한다', async (status) => {
  const dropped = vi.fn();
  const box = createOutbox(memStorage(), async () => { throw new ApiError(status, null); }, { autoFlush: false, onDropped: dropped });
  box.push(ev('a'), 'kid1');
  await box.flush();
  expect(box.size()).toBe(1);
  expect(dropped).not.toHaveBeenCalled();
});

test('outbox: 진짜로 버릴 때는 기본 기록(console.warn)에 더해 onDropped도 부른다', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const dropped = vi.fn();
    const box = createOutbox(memStorage(), async () => { throw new ApiError(404, { error: '찾을 수 없습니다' }); }, { autoFlush: false, onDropped: dropped });
    box.push(ev('a'), 'kid1');
    await box.flush();
    expect(box.size()).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(dropped).toHaveBeenCalledTimes(1);
  } finally {
    warn.mockRestore();
  }
});

test('outbox: 네트워크 오류(ApiError 아님)도 남겨 둔다', async () => {
  const box = createOutbox(memStorage(), async () => { throw new TypeError('offline'); }, { autoFlush: false });
  box.push(ev('a'), 'kid1');
  await box.flush();
  expect(box.size()).toBe(1);
});
