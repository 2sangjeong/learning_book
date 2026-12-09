import { expect, test } from 'vitest';
import { validateEvent } from '../../src/logic/events.js';
import { answerEvent, createProfile, getProgress, makeApp, postEvents, setupPin } from './helpers.js';

const S1 = 'math.b1.s1';

async function fresh(interaction: 'drag' | 'tap' = 'drag') {
  const h = await makeApp();
  const token = await setupPin(h);
  const id = await createProfile(h, token, '아이1', interaction);
  return { h, token, id };
}

test('validateEvent: 필수 필드 누락·모르는 type → null', () => {
  const ok = answerEvent(S1, 'count:3');
  expect(validateEvent(ok)).toMatchObject({ type: 'answer', correct: true, problemKey: 'count:3' });
  for (const k of ['eventId', 'ts', 'device', 'stepId', 'type']) {
    const { [k]: _drop, ...rest } = ok;
    expect(validateEvent(rest)).toBeNull();
  }
  expect(validateEvent({ ...ok, type: 'bogus' })).toBeNull();
  expect(validateEvent({ ...ok, device: 'toaster' })).toBeNull();
  expect(validateEvent({ ...ok, eventId: '' })).toBeNull();
  expect(validateEvent({ ...ok, eventId: 'x'.repeat(65) })).toBeNull();
  expect(validateEvent({ ...ok, ts: 'yesterday' })).toBeNull();
  expect(validateEvent({ ...ok, correct: 'yes' })).toBeNull();
  expect(validateEvent({ ...ok, helpShown: undefined })).toBeNull();
  expect(validateEvent({ ...ok, problemKey: 3 })).toBeNull();
  expect(validateEvent({ ...ok, msSinceProblemStart: -1 })).toBeNull();
  const { value: _v, ...noValue } = ok;
  expect(validateEvent(noValue)).toBeNull();
  for (const bad of [null, 'x', 3, [], undefined]) expect(validateEvent(bad)).toBeNull();
});

test('validateEvent: answer 외 종류는 payload 없이도 통과', () => {
  const base = { eventId: 'a', ts: '2026-12-10T19:03:12+09:00', device: 'android', stepId: S1 };
  for (const type of ['step_start', 'problem_start', 'problem_skip', 'drag_drop', 'help_count_together', 'step_complete', 'book_complete', 'session_end']) {
    expect(validateEvent({ ...base, type })).toMatchObject({ type, eventId: 'a' });
  }
});

test('events: 배열이 아니거나 100개 초과면 400', async () => {
  const { h, id } = await fresh();
  expect((await postEvents(h, id, { a: 1 })).statusCode).toBe(400);
  const many = Array.from({ length: 101 }, () => answerEvent(S1, 'count:1'));
  expect((await postEvents(h, id, many)).statusCode).toBe(400);
  const hundred = Array.from({ length: 100 }, (_, i) => answerEvent(S1, 'count:' + i, { correct: false }));
  const r = await postEvents(h, id, hundred);
  expect(r.statusCode).toBe(200);
  expect(r.json()).toMatchObject({ accepted: 100, duplicates: 0, rejected: 0 });
  await h.app.close();
});

test('events: 같은 eventId 재전송은 duplicates, 진도 불변', async () => {
  const { h, id } = await fresh();
  const ev = answerEvent(S1, 'count:3');
  const first = await postEvents(h, id, [ev]);
  expect(first.json()).toMatchObject({ accepted: 1, duplicates: 0, rejected: 0 });
  const before = await getProgress(h, id);
  expect(before[S1]?.cleanKeys).toEqual(['count:3']);
  const again = await postEvents(h, id, [ev, ev]);
  expect(again.statusCode).toBe(200);
  expect(again.json()).toMatchObject({ accepted: 0, duplicates: 2, rejected: 0 });
  expect(await getProgress(h, id)).toEqual(before);
  const rows = h.app.inject({ url: '/api/profiles/' + id + '/progress' });
  expect((await rows).statusCode).toBe(200);
  await h.app.close();
});

test('events: 형식이 틀린 이벤트는 rejected로 세고 배치는 200', async () => {
  const { h, id } = await fresh();
  const good = answerEvent(S1, 'count:3');
  const r = await postEvents(h, id, [good, { eventId: 'z' }, 'junk', null, { ...good, eventId: 'q', type: 'nope' }]);
  expect(r.statusCode).toBe(200);
  expect(r.json()).toMatchObject({ accepted: 1, duplicates: 0, rejected: 4 });
  expect((r.json() as { progress: Record<string, { cleanKeys: string[] }> }).progress[S1]?.cleanKeys).toEqual(['count:3']);
  await h.app.close();
});

test('events: 응답 progress는 잠금 규칙이 적용된다(drag: 첫 단계만 open)', async () => {
  const { h, id } = await fresh();
  const r = await postEvents(h, id, []);
  const p = (r.json() as { progress: Record<string, { state: string }> }).progress;
  expect(p[S1]?.state).toBe('open');
  expect(p['math.b1.s2']?.state).toBe('locked');
  expect(p['math.b2.s1']?.state).toBe('locked');
  await h.app.close();
});

test('교차 기기: ipad k1, android k2, android k1 → cleanKeys [k1,k2]', async () => {
  const { h, id } = await fresh();
  await postEvents(h, id, [answerEvent(S1, 'k1', { device: 'ipad' })]);
  await postEvents(h, id, [answerEvent(S1, 'k2', { device: 'android' })]);
  await postEvents(h, id, [answerEvent(S1, 'k1', { device: 'android' })]);
  expect((await getProgress(h, id))[S1]?.cleanKeys).toEqual(['k1', 'k2']);
  await h.app.close();
});

test('도움을 본 정답·오답은 cleanKeys에 들어가지 않지만 이벤트는 기록된다', async () => {
  const { h, id } = await fresh();
  const r = await postEvents(h, id, [
    answerEvent(S1, 'k1', { helpShown: true }),
    answerEvent(S1, 'k2', { correct: false }),
    answerEvent(S1, 'k3'),
  ]);
  expect(r.json()).toMatchObject({ accepted: 3 });
  expect((await getProgress(h, id))[S1]?.cleanKeys).toEqual(['k3']);
  await h.app.close();
});

test('K13: 아이 A 이벤트는 아이 B progress에 0건', async () => {
  const { h, token, id: a } = await fresh();
  const b = await createProfile(h, token, '아이2');
  await postEvents(h, a, [answerEvent(S1, 'k1'), answerEvent(S1, 'k2')]);
  expect((await getProgress(h, b))[S1]?.cleanKeys).toEqual([]);
  expect((await getProgress(h, a))[S1]?.cleanKeys).toEqual(['k1', 'k2']);
  // 같은 eventId를 다른 아이가 보내도 먼저 받은 쪽에 남는다(전역 PK) — B로는 반영되지 않는다
  const dup = answerEvent(S1, 'kz');
  await postEvents(h, a, [dup]);
  const rb = await postEvents(h, b, [dup]);
  expect(rb.json()).toMatchObject({ accepted: 0, duplicates: 1 });
  expect((await getProgress(h, b))[S1]?.cleanKeys).toEqual([]);
  await h.app.close();
});

test('tap 프로필: 1권 1단계는 항상 열려 있고 완료 뒤에도 계속 센다', async () => {
  const { h, id } = await fresh('tap');
  const r = await postEvents(h, id, ['a', 'b', 'c', 'd'].map((k) => answerEvent(S1, k)));
  const p = (r.json() as { progress: Record<string, { state: string; cleanKeys: string[] }> }).progress;
  expect(p[S1]?.state).toBe('complete');
  expect(p['math.b1.s2']?.state).toBe('locked');
  expect(p[S1]?.cleanKeys).toEqual(['a', 'b', 'c']);
  await h.app.close();
});

async function completeStep(h: Awaited<ReturnType<typeof makeApp>>, id: string, step: string, tag: string) {
  return postEvents(h, id, ['1', '2', '3'].map((k) => answerEvent(step, tag + k)));
}

test('K16: 핵심 단계는 answer 이벤트만으로 complete가 되지 않는다', async () => {
  const { h, id } = await fresh();
  await completeStep(h, id, 'math.b1.s1', 'a');
  await completeStep(h, id, 'math.b1.s2', 'b');
  const r = await completeStep(h, id, 'math.b1.s3', 'c');
  const p = (r.json() as { progress: Record<string, { state: string }> }).progress;
  expect(p['math.b1.s1']?.state).toBe('complete');
  expect(p['math.b1.s2']?.state).toBe('complete');
  expect(p['math.b1.s3']?.state).toBe('awaitingConfirm');
  expect(p['math.b1.s4']?.state).toBe('locked');
  // 클라이언트가 보낸 step_complete는 기록만 한다
  const sc = await postEvents(h, id, [
    { eventId: 'sc1', ts: '2026-12-10T19:03:12+09:00', device: 'ipad', stepId: 'math.b1.s3', type: 'step_complete' },
  ]);
  expect((sc.json() as { progress: Record<string, { state: string }> }).progress['math.b1.s3']?.state).toBe('awaitingConfirm');
  await h.app.close();
});

test('내용에 없는 stepId 이벤트는 저장하지 않고 rejected로 센다(다시 보내도 duplicates가 아니다)', async () => {
  const { h, id } = await fresh();
  const bad = answerEvent('math.zz.s9', 'k1');
  const good = answerEvent(S1, 'count:3');
  const r = await postEvents(h, id, [bad, good]);
  expect(r.json()).toMatchObject({ accepted: 1, duplicates: 0, rejected: 1 });
  expect(Object.keys((r.json() as { progress: object }).progress)).not.toContain('math.zz.s9');
  // 저장되지 않았으므로 다시 보내도 같은 결과다
  const again = await postEvents(h, id, [bad]);
  expect(again.json()).toMatchObject({ accepted: 0, duplicates: 0, rejected: 1 });
  await h.app.close();
});

test('events: 그림→식의 식 고르기(stage equation)는 correct여도 풀이로 세지 않고, 합(stage sum)은 센다', async () => {
  const { h, id } = await fresh();
  const r = await postEvents(h, id, [
    answerEvent(S1, 'equation:12+5', { stage: 'equation', correct: true }),
    answerEvent(S1, 'equation:12+5', { stage: 'sum', correct: true }),
  ]);
  expect(r.json()).toMatchObject({ accepted: 2, rejected: 0 });
  expect((await getProgress(h, id))[S1]?.cleanKeys).toEqual(['equation:12+5']);
  const only = await fresh();
  await postEvents(only.h, only.id, [answerEvent(S1, 'equation:1+2', { stage: 'equation', correct: true })]);
  expect((await getProgress(only.h, only.id))[S1]?.cleanKeys).toEqual([]);
  await h.app.close();
  await only.h.app.close();
});
test('미리 하기: 잠긴 단계에 맞는 answer를 보내도 진도는 그대로 locked(이벤트는 기록만)', async () => {
  const { h, id } = await fresh();
  const r = await postEvents(h, id, ['a', 'b', 'c', 'd'].map((k) => answerEvent('math.b2.s3', k, { mode: 'peek' })));
  expect(r.json()).toMatchObject({ accepted: 4 });
  const p = await getProgress(h, id);
  expect(p['math.b2.s3']?.state).toBe('locked');
  expect(p['math.b2.s3']?.cleanKeys).toEqual([]);
  // mode 없이 보내도 잠긴 단계는 그대로다
  await postEvents(h, id, ['e', 'f', 'g'].map((k) => answerEvent('math.b2.s3', k)));
  expect((await getProgress(h, id))['math.b2.s3']?.state).toBe('locked');
  await h.app.close();
});

test('복습: 끝낸 단계에 answer를 더 보내도 진도는 그대로 complete, cleanKeys도 그대로', async () => {
  const { h, id } = await fresh();
  await postEvents(h, id, ['a', 'b', 'c'].map((k) => answerEvent(S1, k)));
  await postEvents(h, id, ['r1', 'r2', 'r3', 'r4'].map((k) => answerEvent(S1, k, { mode: 'review' })));
  const p = await getProgress(h, id);
  expect(p[S1]?.state).toBe('complete');
  expect(p[S1]?.cleanKeys).toEqual(['a', 'b', 'c']);
  await h.app.close();
});

test('mode가 있는 answer는 열린 단계에서도 진도에 세지 않는다(주소로 review를 직접 열어도 진도가 몰래 늘지 않는다)', async () => {
  const { h, id } = await fresh();
  await postEvents(h, id, ['a', 'b', 'c', 'd'].map((k) => answerEvent(S1, k, { mode: 'review' })));
  const p = await getProgress(h, id);
  expect(p[S1]?.state).toBe('open');
  expect(p[S1]?.cleanKeys).toEqual([]);
  await h.app.close();
});

test('validateEvent: mode가 있으면 review 또는 peek만 받는다', () => {
  for (const mode of ['review', 'peek']) expect(validateEvent(answerEvent(S1, 'k', { mode }))).toMatchObject({ mode });
  for (const mode of ['normal', '', null, 1, 'Review']) expect(validateEvent(answerEvent(S1, 'k', { mode }))).toBeNull();
  expect(validateEvent(answerEvent(S1, 'k'))).not.toBeNull();
});

test('잘못된 mode 이벤트는 rejected로 세고 진도에 반영하지 않는다', async () => {
  const { h, id } = await fresh();
  const r = await postEvents(h, id, ['a', 'b', 'c'].map((k) => answerEvent(S1, k, { mode: 'normal' })));
  expect(r.json()).toMatchObject({ accepted: 0, rejected: 3 });
  expect((await getProgress(h, id))[S1]?.cleanKeys).toEqual([]);
  await h.app.close();
});
