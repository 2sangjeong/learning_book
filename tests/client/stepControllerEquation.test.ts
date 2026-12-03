// 맞힌 뒤 식을 천천히 보여 주는 흐름(리뷰 I1)과 그림→식 answer 기록, 활동이 시작하지 못할 때의 안내.
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import type { Api } from '../../src/client/api.js';
import { createStepController, EQUATION_HOLD_MS, type ControllerUi } from '../../src/client/stepController.js';
import type { ActivityView } from '../../src/client/view3d/contract.js';
import type { ContentDoc, StepDef } from '../../src/content/types.js';
import { activities } from '../../src/logic/activities/index.js';
import type { ActivityDef, BaseState, PieceView } from '../../src/logic/activities/contract.js';
import type { Event } from '../../src/logic/events.js';
import type { Problem } from '../../src/logic/problem.js';
import { REPO_ROOT } from '../fixtures/paths.js';

const slice = JSON.parse(readFileSync(`${REPO_ROOT}/content/math.slice.json`, 'utf8')) as ContentDoc;
const full = JSON.parse(readFileSync(`${REPO_ROOT}/content/math.json`, 'utf8')) as ContentDoc;
const allSteps = full.books.flatMap((b) => b.steps);
const addStep = slice.books[1]!.steps[0] as StepDef;
const P1: Problem = { kind: 'add', a: 8, b: 5, sum: 13, choices: [12, 13, 14] };
const P2: Problem = { kind: 'add', a: 9, b: 4, sum: 13, choices: [11, 13, 15] };

afterEach(() => vi.useRealTimers());

function build(opts: { step: StepDef; activity: ActivityDef; problems: Problem[]; say?: (display: string) => Promise<void>; ui?: ControllerUi; holdMs?: number }) {
  const sent: Event[] = [];
  const resets: string[] = [];
  const lines: string[] = [];
  const problems = [...opts.problems];
  const view: ActivityView = {
    mount: () => {},
    render: () => {},
    reset: (k) => { resets.push(k); },
    play: async () => {},
    onIntent: () => {},
    unmount: () => {},
  };
  const ctl = createStepController({
    step: opts.step,
    activity: opts.activity,
    generator: { next: () => problems.shift() as Problem },
    view,
    speaker: { available: true, say: async (l) => { await (opts.say?.(l.display) ?? Promise.resolve()); }, count: () => async () => {}, prefetch: () => {}, cancel: () => {}, unlock: () => {}, lastLatencyMs: () => null, lastCacheStatus: () => null, setGaps: () => undefined, hasClips: () => false },
    outbox: { push: (ev: Event) => { sent.push(ev); }, flush: async () => {} },
    api: { progress: async () => ({}) } as unknown as Api,
    profileId: 'kid1',
    device: 'ipad',
    now: () => Date.now(),
    ui: { setLine: (l) => { lines.push(l.display); }, ...opts.ui },
    ...(opts.holdMs === undefined ? {} : { equationHoldMs: opts.holdMs }),
  });
  return { ctl, sent, resets, lines };
}

function fillFrame(ctl: { state(): BaseState; intent: (a: never) => void } & object, activity: ActivityDef): void {
  const s = ctl.state() as BaseState & { pieces: PieceView[] };
  const slots = activity.slots(s);
  const free = slots.filter((sl) => !s.pieces.some((p) => p.slot === sl.id));
  const loose = s.pieces.filter((p) => !p.fixed);
  free.forEach((sl, i) => (ctl as unknown as { intent: (a: unknown) => void }).intent({ t: 'drop', pieceId: (loose[i] as PieceView).id, at: sl.center }));
}

const flush = async (ms = 0): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
};

test('맞히면 식이 말풍선에 남고, 최소 시간(2.5초) 동안 다음 문제로 넘어가지 않는다', async () => {
  vi.useFakeTimers();
  const activity = activities['ten-frame-add'] as ActivityDef;
  const h = build({ step: addStep, activity, problems: [P1, P2] });
  h.ctl.start();
  await flush();
  fillFrame(h.ctl, activity);
  h.ctl.answer(13);
  await flush();
  expect(h.lines.at(-1)).toContain('=');
  const equation = h.lines.at(-1);
  await flush(EQUATION_HOLD_MS - 1);
  expect(h.resets).toHaveLength(1); // 아직 첫 문제
  expect(h.lines.at(-1)).toBe(equation);
  await flush(1);
  expect(h.resets).toHaveLength(2);
  expect(EQUATION_HOLD_MS).toBeGreaterThanOrEqual(2500);
});

test('식을 읽는 음성이 최소 시간보다 길면 끝날 때까지 기다린다', async () => {
  vi.useFakeTimers();
  const activity = activities['ten-frame-add'] as ActivityDef;
  let done: () => void = () => {};
  const h = build({
    step: addStep,
    activity,
    problems: [P1, P2],
    say: (d) => (d.includes('=') ? new Promise<void>((r) => { done = r; }) : Promise.resolve()),
  });
  h.ctl.start();
  await flush();
  fillFrame(h.ctl, activity);
  h.ctl.answer(13);
  await flush(EQUATION_HOLD_MS * 3);
  expect(h.resets).toHaveLength(1); // 음성이 끝나지 않았다
  done();
  await flush();
  expect(h.resets).toHaveLength(2);
});

test('활동이 다음 문제를 시작하지 못하면 onFatal로 알리고 던지지 않는다', async () => {
  const base = activities['ten-frame-add'] as ActivityDef;
  let calls = 0;
  const activity: ActivityDef = {
    ...base,
    init: (p, o) => {
      calls += 1;
      if (calls > 1) throw new Error('boom');
      return base.init(p, o);
    },
  };
  const onFatal = vi.fn();
  const h = build({ step: addStep, activity, problems: [P1, P2], ui: { onFatal }, holdMs: 0 });
  h.ctl.start();
  await new Promise((r) => setTimeout(r, 0));
  fillFrame(h.ctl, activity);
  h.ctl.answer(13);
  await new Promise((r) => setTimeout(r, 20));
  expect(onFatal).toHaveBeenCalledTimes(1);
  expect((onFatal.mock.calls[0] as [Error])[0].message).toBe('boom');
});

test('onFatal이 없으면 시작 오류를 그대로 던진다', () => {
  const base = activities['ten-frame-add'] as ActivityDef;
  const activity: ActivityDef = { ...base, init: () => { throw new Error('boom'); } };
  const h = build({ step: addStep, activity, problems: [P1] });
  expect(() => h.ctl.start()).toThrow('boom');
});

test('to-equation: 식 고르기는 stage equation으로 남기고(맞으면 correct true, 틀리면 false), 합을 맞힌 answer(stage sum)만 센다', async () => {
  const step = allSteps.find((s) => s.activity === 'to-equation') as StepDef;
  const activity = activities['to-equation'] as ActivityDef;
  const P: Problem = { kind: 'equation', a: 12, b: 5, sum: 17, eqChoices: [{ a: 12, b: 5 }, { a: 11, b: 5 }, { a: 13, b: 5 }], choices: [16, 17, 18] };
  const h = build({ step, activity, problems: [P, P], holdMs: 0 });
  h.ctl.start();
  await new Promise((r) => setTimeout(r, 5));
  h.ctl.answer({ a: 11, b: 5 }); // 틀린 식
  await new Promise((r) => setTimeout(r, 5));
  const answers = (): Event[] => h.sent.filter((e) => e.type === 'answer');
  expect(answers()[0]).toMatchObject({ stage: 'equation', correct: false });
  // 도움이 끝나면 다시 식을 묻는다
  await new Promise((r) => setTimeout(r, 30));
  h.ctl.answer({ a: 12, b: 5 }); // 맞는 식
  await new Promise((r) => setTimeout(r, 5));
  expect(answers()[1]).toMatchObject({ stage: 'equation', correct: true });
  h.ctl.answer(17);
  await new Promise((r) => setTimeout(r, 5));
  const last = answers()[2] as Event;
  expect(last).toMatchObject({ stage: 'sum', correct: true });
});
