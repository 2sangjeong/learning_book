import { expect, test } from 'vitest';
import { answerEvent, createProfile, makeApp, postEvents, setupPin } from './helpers.js';

const CORE = 'math.b1.s3';
const at = (ts: string) => ({ ts });

/** 1권 1·2단계를 끝내고 3단계에서 오답 2·정답 3(6/12/18초), 같이 세기 2회 → 부모 확인 1회 */
async function fixture() {
  const h = await makeApp();
  const token = await setupPin(h);
  const id = await createProfile(h, token);
  for (const [step, tag] of [['math.b1.s1', 'a'], ['math.b1.s2', 'b']] as const) {
    await postEvents(h, id, ['1', '2', '3'].map((k) => answerEvent(step, tag + k)));
  }
  await postEvents(h, id, [
    answerEvent(CORE, 'w1', { correct: false, msSinceProblemStart: 90_000 }),
    answerEvent(CORE, 'w2', { correct: false, msSinceProblemStart: 70_000 }),
    answerEvent(CORE, 'c1', { msSinceProblemStart: 6000 }),
    answerEvent(CORE, 'c2', { msSinceProblemStart: 12_000 }),
    answerEvent(CORE, 'c3', { msSinceProblemStart: 18_000 }),
    { eventId: 'sh1', ts: '2026-12-10T19:03:12+09:00', device: 'ipad', stepId: CORE, type: 'help_count_together' },
    { eventId: 'sh2', ts: '2026-12-10T19:03:12+09:00', device: 'ipad', stepId: CORE, type: 'help_count_together' },
  ]);
  h.clock.t += 5000;
  const c = await h.app.inject({
    method: 'POST',
    url: '/api/profiles/' + id + '/steps/' + CORE + '/confirm',
    headers: { 'x-parent-token': token, 'x-device': 'android' },
  });
  expect(c.statusCode).toBe(200);
  return { h, token, id };
}

test('summary: 픽스처 이벤트 → attempts 5, helps 2, avgMs 12000, confirmations 1', async () => {
  const { h, token, id } = await fixture();
  const sum = (await h.app.inject({ url: '/api/parent/summary', headers: { 'x-parent-token': token } })).json() as Array<Record<string, unknown>>;
  const row = sum.find((r) => r['profileId'] === id && r['stepId'] === CORE);
  expect(row).toEqual({
    profileId: id,
    stepId: CORE,
    attempts: 5,
    helps: 2,
    avgMs: 12_000,
    completedAt: new Date(h.clock.t - 5000).toISOString(),
    confirmations: [{ ts: new Date(h.clock.t).toISOString(), device: 'android' }],
  });
  await h.app.close();
});

test('book_complete 이벤트는 요약의 시도·도움 수에 섞이지 않는다', async () => {
  const { h, token, id } = await fixture();
  await postEvents(h, id, [{ eventId: 'bc-x', ...at('2026-12-10T19:10:00+09:00'), device: 'ipad', stepId: 'math.b1.s4', type: 'book_complete', bookId: 'math.b1' }]);
  const sum = (await h.app.inject({ url: '/api/parent/summary', headers: { 'x-parent-token': token } })).json() as Array<Record<string, unknown>>;
  expect(sum.find((r) => r['stepId'] === 'math.b1.s4')).toMatchObject({ attempts: 0, helps: 0, avgMs: null });
  expect(sum.find((r) => r['stepId'] === CORE)).toMatchObject({ attempts: 5, helps: 2 });
  await h.app.close();
});

test('achievements: book_complete를 보낸 권만 돌려준다(아이별, 중복 없음), 없는 아이는 404', async () => {
  const { h, token, id } = await fixture();
  const other = await createProfile(h, token, '아이2');
  const get = async (pid: string) => h.app.inject({ url: '/api/profiles/' + pid + '/achievements' });
  expect((await get(id)).json()).toEqual({ bookIds: [] });
  const ev = (eventId: string, bookId: string) => ({ eventId, ts: '2026-12-10T19:10:00+09:00', device: 'ipad', stepId: 'math.b1.s4', type: 'book_complete', bookId });
  await postEvents(h, id, [ev('bc1', 'math.b1'), ev('bc2', 'math.b1')]);
  expect((await get(id)).json()).toEqual({ bookIds: ['math.b1'] });
  expect((await get(other)).json()).toEqual({ bookIds: [] });
  expect((await get('nope')).statusCode).toBe(404);
  await h.app.close();
});
test('mode가 있는 이벤트(복습·미리 하기)는 요약의 시도·도움·평균 시간에서 빠진다', async () => {
  const { h, token, id } = await fixture();
  await postEvents(h, id, [
    answerEvent(CORE, 'r1', { msSinceProblemStart: 1000, mode: 'review' }),
    answerEvent(CORE, 'r2', { correct: false, msSinceProblemStart: 500, mode: 'review' }),
    { eventId: 'rh1', ts: '2026-12-10T19:03:12+09:00', device: 'ipad', stepId: CORE, type: 'help_count_together', mode: 'review' },
  ]);
  const sum = (await h.app.inject({ url: '/api/parent/summary', headers: { 'x-parent-token': token } })).json() as Array<Record<string, unknown>>;
  expect(sum.find((r) => r['stepId'] === CORE)).toMatchObject({ attempts: 5, helps: 2, avgMs: 12_000 });
  await h.app.close();
});
