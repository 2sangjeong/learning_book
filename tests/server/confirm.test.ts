import { expect, test } from 'vitest';
import { answerEvent, createProfile, makeApp, postEvents, setupPin } from './helpers.js';

const CORE = 'math.b1.s3';

async function toAwaiting() {
  const h = await makeApp();
  const token = await setupPin(h);
  const id = await createProfile(h, token);
  for (const [step, tag] of [['math.b1.s1', 'a'], ['math.b1.s2', 'b'], [CORE, 'c']] as const) {
    await postEvents(h, id, ['1', '2', '3'].map((k) => answerEvent(step, tag + k)));
  }
  return { h, token, id };
}
const confirm = (h: Awaited<ReturnType<typeof makeApp>>, id: string, step: string, token?: string, device?: string) =>
  h.app.inject({
    method: 'POST',
    url: '/api/profiles/' + id + '/steps/' + step + '/confirm',
    headers: { ...(token ? { 'x-parent-token': token } : {}), ...(device ? { 'x-device': device } : {}) },
  });

test('confirm: 준비 전 409, 토큰 없으면 403, 준비+토큰 → complete, parent_log 1행(device)', async () => {
  const h0 = await makeApp();
  const token0 = await setupPin(h0);
  const id0 = await createProfile(h0, token0);
  expect((await confirm(h0, id0, CORE, token0)).statusCode).toBe(409); // open 상태
  expect((await confirm(h0, id0, CORE, token0)).json()).toMatchObject({ error: 'not-ready' });
  await h0.app.close();

  const { h, token, id } = await toAwaiting();
  expect((await confirm(h, id, CORE)).statusCode).toBe(403);
  h.clock.t += 5_000;
  const ok = await confirm(h, id, CORE, token, 'android');
  expect(ok.statusCode).toBe(200);
  const p = ok.json() as Record<string, { state: string; confirmedAt?: string }>;
  expect(p[CORE]?.state).toBe('complete');
  expect(p[CORE]?.confirmedAt).toBe(new Date(h.clock.t).toISOString());
  expect(p['math.b1.s4']?.state).toBe('open'); // 다음 단계가 열린다
  // 두 번째 확인은 준비 상태가 아니므로 409, 로그는 늘지 않는다
  expect((await confirm(h, id, CORE, token)).statusCode).toBe(409);
  const sum = (await h.app.inject({ url: '/api/parent/summary', headers: { 'x-parent-token': token } })).json() as Array<{
    stepId: string;
    confirmations: Array<{ ts: string; device: string }>;
  }>;
  const row = sum.find((r) => r.stepId === CORE);
  expect(row?.confirmations).toEqual([{ ts: new Date(h.clock.t - 0).toISOString(), device: 'android' }]);
  await h.app.close();
});

test('confirm: X-Device가 없거나 모르는 값이면 other, 없는 프로필·단계는 404', async () => {
  const { h, token, id } = await toAwaiting();
  expect((await confirm(h, 'nope', CORE, token)).statusCode).toBe(404);
  expect((await confirm(h, id, 'math.zz.s9', token)).statusCode).toBe(404);
  await confirm(h, id, CORE, token, 'toaster');
  const sum = (await h.app.inject({ url: '/api/parent/summary', headers: { 'x-parent-token': token } })).json() as Array<{
    stepId: string;
    confirmations: Array<{ device: string }>;
  }>;
  expect(sum.find((r) => r.stepId === CORE)?.confirmations[0]?.device).toBe('other');
  await h.app.close();
});

test('GET /api/parent/summary: 단계별 시도·도움·평균 시간·완료 시각', async () => {
  const h = await makeApp();
  const token = await setupPin(h);
  const id = await createProfile(h, token);
  await postEvents(h, id, [
    answerEvent('math.b1.s1', 'k1', { correct: false, msSinceProblemStart: 9000 }),
    answerEvent('math.b1.s1', 'k1', { msSinceProblemStart: 2000 }),
    answerEvent('math.b1.s1', 'k2', { msSinceProblemStart: 4000 }),
    answerEvent('math.b1.s1', 'k3', { msSinceProblemStart: 6000 }),
    { eventId: 'h1', ts: '2026-12-10T19:03:12+09:00', device: 'ipad', stepId: 'math.b1.s1', type: 'help_count_together' },
    { eventId: 'h2', ts: '2026-12-10T19:03:12+09:00', device: 'ipad', stepId: 'math.b1.s1', type: 'help_count_together' },
  ]);
  const sum = (await h.app.inject({ url: '/api/parent/summary', headers: { 'x-parent-token': token } })).json();
  expect(sum).toEqual([
    {
      profileId: id,
      stepId: 'math.b1.s1',
      attempts: 4,
      helps: 2,
      avgMs: 4000,
      completedAt: new Date(h.clock.t).toISOString(),
      confirmations: [],
    },
  ]);
  await h.app.close();
});
