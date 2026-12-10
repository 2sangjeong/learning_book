import { expect, test } from 'vitest';
import { createStepController, submitVisible } from '../../src/client/stepController.js';
import type { ActivityView } from '../../src/client/view3d/contract.js';
import { activities } from '../../src/logic/activities/index.js';
import type { Action, ActivityDef } from '../../src/logic/activities/contract.js';
import type { Event } from '../../src/logic/events.js';
import type { Problem } from '../../src/logic/problem.js';
import { steps } from '../fixtures/steps.js';

const activity = activities['place-value-build'] as ActivityDef;

function setup(problem: Problem, def: ActivityDef = activity) {
  const sent: Event[] = [];
  const renders: unknown[][] = [];
  let intent: ((a: Action) => void) | null = null;
  const view: ActivityView = {
    mount: () => {},
    render: (...args: unknown[]) => { renders.push(args); },
    reset: () => {},
    play: async () => {},
    onIntent: (cb) => { intent = cb; },
    unmount: () => {},
  };
  const ctl = createStepController({
    step: steps.b1s4,
    activity: def,
    generator: { next: () => problem },
    view,
    speaker: { available: true, say: () => Promise.resolve(), count: () => async () => {}, prefetch: () => {}, cancel: () => {}, unlock: () => {}, lastLatencyMs: () => null, lastCacheStatus: () => null, setGaps: () => undefined, hasClips: () => false },
    outbox: { push: (ev: Event) => { sent.push(ev); }, flush: async () => {} },
    api: { progress: async () => ({}) },
    profileId: 'kid',
    device: 'ipad',
    now: () => 1000,
  });
  ctl.start();
  void intent;
  const slotAt = (id: string) => activity.slots(ctl.state()).find((s) => s.id === id)!.center;
  /** 공급대의 막대·낱개를 칸에 놓는다 */
  const put = (kind: 'rod' | 'unit', slot: string) => {
    const piece = activity.pieces(ctl.state()).find((p) => p.kind === kind && p.slot === null)!;
    ctl.intent({ t: 'drop', pieceId: piece.id, at: slotAt(slot) });
  };
  const fill = (rods: number, ones: number) => {
    for (let i = 0; i < rods; i++) put('rod', 'rs' + i);
    for (let i = 0; i < ones; i++) put('unit', 'us' + i);
  };
  const answers = () => sent.filter((e) => e.type === 'answer');
  return { ctl, sent, fill, answers, renders };
}

test('만들기 정답: submit이 answer 이벤트({built}, correct, helpShown false)로 남는다', () => {
  const h = setup({ kind: 'build', n: 23 });
  h.fill(2, 3);
  h.ctl.intent({ t: 'submit' });
  expect(h.answers()).toHaveLength(1);
  expect(h.answers()[0]).toMatchObject({ value: { built: { rods: 2, ones: 3 } }, correct: true, helpShown: false, problemKey: 'build:23' });
  h.ctl.dispose();
});

test('낱개 10개 이상으로 합만 맞은 submit은 답으로 남기지 않는다(틀림이 아니므로 help도 없다)', () => {
  const h = setup({ kind: 'build', n: 23 });
  h.fill(1, 13);
  h.ctl.intent({ t: 'submit' });
  expect(h.answers()).toHaveLength(0);
  expect(h.sent.some((e) => e.type === 'help_count_together')).toBe(false);
  expect(h.ctl.state().helpUsed).toBe(false);
  h.ctl.dispose();
});

test('만들기 오답: answer(correct false) 뒤 help_count_together가 남는다', () => {
  const h = setup({ kind: 'build', n: 23 });
  h.fill(2, 2);
  h.ctl.intent({ t: 'submit' });
  expect(h.answers()[0]).toMatchObject({ value: { built: { rods: 2, ones: 2 } }, correct: false, helpShown: false });
  expect(h.sent.filter((e) => e.type === 'help_count_together')).toHaveLength(1);
  h.ctl.dispose();
});

test('이미 판정된(helping) 뒤의 submit이나 무시된 submit은 답으로 남지 않는다', () => {
  const h = setup({ kind: 'build', n: 23 });
  h.fill(2, 2);
  h.ctl.intent({ t: 'submit' });
  h.ctl.intent({ t: 'submit' });
  expect(h.answers()).toHaveLength(1);
  h.ctl.dispose();
});

test('submit 기록: activity.submittedAnswer가 있으면 그 값을, 없으면 {built}를 남긴다', () => {
  const custom: ActivityDef = { ...activity, submittedAnswer: () => ({ plates: [4, 4, 4] }) };
  const h = setup({ kind: 'build', n: 23 }, custom);
  h.fill(2, 3);
  h.ctl.intent({ t: 'submit' });
  expect(h.answers()).toHaveLength(1);
  expect(h.answers()[0]).toMatchObject({ value: { plates: [4, 4, 4] }, correct: true, problemKey: 'build:23' });
  h.ctl.dispose();
  const plain = setup({ kind: 'build', n: 23 });
  plain.fill(2, 3);
  plain.ctl.intent({ t: 'submit' });
  expect(plain.answers()[0]).toMatchObject({ value: { built: { rods: 2, ones: 3 } } });
  plain.ctl.dispose();
});

test('"다 했어요" 버튼은 activity.submits이고 조작 중일 때만 보인다(만들기는 그대로, 다른 활동은 숨김)', () => {
  const build = activity.init({ kind: 'build', n: 23 }, { interaction: 'drag' });
  expect(activity.submits).toBe(true);
  expect(submitVisible(activity, { ...build, phase: 'manipulate' })).toBe(true);
  expect(submitVisible(activity, { ...build, phase: 'helping' })).toBe(false);
  const other = activities['take-away'] as ActivityDef;
  expect(other.submits).not.toBe(true);
  expect(submitVisible(other, { ...build, phase: 'manipulate' })).toBe(false);
});

test('"다 했어요" 버튼은 설명 모드(explain)에서는 보이지 않는다(몇씩 몇 묶음의 설명 모드는 submit을 판정하지 않는다)', () => {
  const groups = activities['build-groups'] as ActivityDef;
  const s = groups.init({ kind: 'groups', k: 3, m: 4, n: 12, answer: 12, choices: [11, 12, 13] }, { interaction: 'drag', explain: true });
  expect(groups.submits).toBe(true);
  expect(s.explain).toBe(true);
  expect(submitVisible(groups, s)).toBe(false);
  expect(submitVisible(groups, { ...s, explain: false })).toBe(true);
});

test('controller: view.render에 activity.plates(state)를 넷째 인자로 넘기고, plates가 없는 활동은 undefined', () => {
  const disc = { id: 'plate:0', center: { x: 0, y: 0 }, radius: 1.7, tone: 'open' as const, showSlots: true };
  const withPlates: ActivityDef = { ...activity, plates: () => [disc] };
  const h = setup({ kind: 'build', n: 23 }, withPlates);
  expect(h.renders.length).toBeGreaterThan(0);
  expect(h.renders.every((args) => JSON.stringify(args[3]) === JSON.stringify([disc]))).toBe(true);
  h.ctl.dispose();
  const plain = setup({ kind: 'build', n: 23 });
  expect(plain.renders.length).toBeGreaterThan(0);
  expect(plain.renders.every((args) => args[3] === undefined)).toBe(true);
  plain.ctl.dispose();
});
