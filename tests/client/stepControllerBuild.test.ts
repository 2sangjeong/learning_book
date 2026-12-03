import { expect, test } from 'vitest';
import { createStepController } from '../../src/client/stepController.js';
import type { ActivityView } from '../../src/client/view3d/contract.js';
import { activities } from '../../src/logic/activities/index.js';
import type { Action, ActivityDef } from '../../src/logic/activities/contract.js';
import type { Event } from '../../src/logic/events.js';
import type { Problem } from '../../src/logic/problem.js';
import { steps } from '../fixtures/steps.js';

const activity = activities['place-value-build'] as ActivityDef;

function setup(problem: Problem) {
  const sent: Event[] = [];
  let intent: ((a: Action) => void) | null = null;
  const view: ActivityView = {
    mount: () => {},
    render: () => {},
    reset: () => {},
    play: async () => {},
    onIntent: (cb) => { intent = cb; },
    unmount: () => {},
  };
  const ctl = createStepController({
    step: steps.b1s4,
    activity,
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
  return { ctl, sent, fill, answers };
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
