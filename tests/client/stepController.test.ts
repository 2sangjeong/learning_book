import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { AuthExpiredError, type Api } from '../../src/client/api.js';
import { createAuthGate } from '../../src/client/authGate.js';
import { createStepController, type ControllerUi } from '../../src/client/stepController.js';
import type { ActivityView } from '../../src/client/view3d/contract.js';
import type { ContentDoc, StepDef } from '../../src/content/types.js';
import { activities } from '../../src/logic/activities/index.js';
import type { Action, ActivityDef, BaseState, Effect, PieceView } from '../../src/logic/activities/contract.js';
import type { Event } from '../../src/logic/events.js';
import type { ProgressMap } from '../../src/logic/mastery.js';
import { renderLine } from '../../src/logic/lines.js';
import { problemKey, type Problem } from '../../src/logic/problem.js';
import { REPO_ROOT } from '../fixtures/paths.js';

const slice = JSON.parse(readFileSync(`${REPO_ROOT}/content/math.slice.json`, 'utf8')) as ContentDoc;
const step = slice.books[1]!.steps[0] as StepDef;
const activity = activities['ten-frame-add'] as ActivityDef;
const P1: Problem = { kind: 'add', a: 8, b: 5, sum: 13, choices: [12, 13, 14] };
const P2: Problem = { kind: 'add', a: 9, b: 4, sum: 13, choices: [11, 13, 15] };

const tick = async (n = 6): Promise<void> => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

function fakeView() {
  const played: Effect[] = [];
  const renders: PieceView[][] = [];
  const resets: string[] = [];
  const order: string[] = [];
  let intent: ((a: Action) => void) | null = null;
  const view: ActivityView = {
    mount: () => {},
    render: (p) => { renders.push(p); order.push('render'); },
    reset: (k) => { resets.push(k); order.push('reset:' + k); },
    play: async (e) => { played.push(e); },
    onIntent: (cb) => { intent = cb; },
    unmount: vi.fn(),
  };
  return { view, played, renders, resets, order, emit: (a: Action) => intent?.(a) };
}

function harness(opts: { problems?: Problem[]; progress?: ProgressMap | Error; interaction?: 'drag' | 'tap'; explain?: boolean } = {}) {
  const sent: Event[] = [];
  const problems = [...(opts.problems ?? [P1, P2, P1, P2])];
  const lines: string[] = [];
  const speech: string[] = [];
  const api = {
    progress: vi.fn(async () => {
      if (opts.progress instanceof Error) throw opts.progress;
      return opts.progress ?? {};
    }),
  } as unknown as Api;
  const ui: ControllerUi & Record<string, ReturnType<typeof vi.fn>> = {
    setLine: vi.fn((l) => { lines.push(l.display); }),
    setChoices: vi.fn(),
    requestExplain: vi.fn(),
    onAuthExpired: vi.fn(),
    onStepDone: vi.fn(),
  };
  const fv = fakeView();
  let t = 1_000;
  const ctl = createStepController({
    step,
    activity,
    generator: { next: () => problems.shift() as Problem },
    view: fv.view,
    speaker: { available: true, say: async (l) => { speech.push(l.speech); }, cancel: () => {}, unlock: () => {} },
    outbox: { push: (ev: Event) => { sent.push(ev); }, flush: async () => {} },
    api,
    profileId: 'kid1',
    device: 'ipad',
    now: () => (t += 100),
    equationHoldMs: 0, // 식을 보여 두는 시간은 stepControllerEquation.test.ts에서 따로 본다
    interaction: opts.interaction ?? 'drag',
    ...(opts.explain === undefined ? {} : { explain: opts.explain }),
    ui,
  });
  return { ctl, sent, ui, api, fv, lines, speech, types: () => sent.map((e) => e.type) };
}

/** 틀을 가득 채워 질문(ask) 단계로 간다: a=8이면 낱개 2개, a=9이면 낱개 1개를 끌어온다. */
function fillFrame(h: ReturnType<typeof harness>): void {
  const s = h.ctl.state() as BaseState & { pieces: PieceView[] };
  const slots = activity.slots(s);
  const free = slots.filter((sl) => !s.pieces.some((p) => p.slot === sl.id));
  const loose = s.pieces.filter((p) => !p.fixed);
  free.forEach((sl, i) => h.ctl.intent({ t: 'drop', pieceId: (loose[i] as PieceView).id, at: sl.center }));
}

test('controller: 시작할 때마다 problem_start, 끝나지 않은 문제는 answer를 남기지 않는다(새로고침)', async () => {
  const h = harness();
  h.ctl.start();
  await tick();
  h.ctl.dispose(); // 새로고침 = 풀던 문제 버림
  expect(h.types()).toEqual(['step_start', 'problem_start']);
  expect(h.sent[1]).toMatchObject({ stepId: step.id, device: 'ipad', problemKey: 'add:8+5' });
  expect(h.types()).not.toContain('answer');

  const again = harness();
  again.ctl.start();
  again.ctl.start(); // 다시 시작 = 새 문제
  expect(again.types().filter((t) => t === 'problem_start')).toHaveLength(2);
  expect(new Set(again.sent.map((e) => e.eventId)).size).toBe(again.sent.length);
  again.ctl.dispose();
});

test('controller: 시작하면 낱개 말풍선이 나오고 숫자 카드는 질문 단계에서만 보인다', async () => {
  const h = harness();
  h.ctl.start();
  await tick();
  expect(h.lines[0]).toBe('8개랑 5개를 합쳐 볼까?');
  expect(h.speech[0]).toBe(renderLine(step.lines['intro'] ?? [], { a: 8, b: 5 }).speech);
  expect(h.speech[0]).toContain('여덟');
  expect(h.ui['setChoices']).toHaveBeenLastCalledWith(null);
  fillFrame(h);
  await tick();
  expect(h.ui['setChoices']).toHaveBeenLastCalledWith({ kind: 'number', choices: [12, 13, 14] });
  expect(h.lines).toContain('모두 몇 개일까?');
  h.ctl.dispose();
});

test('controller: 틀린 답 → help_count_together 이벤트, 다시 맞히면 answer helpShown:true', async () => {
  const h = harness();
  h.ctl.start();
  fillFrame(h);
  await tick();
  h.ctl.answer(12);
  await tick();
  const wrongTypes = h.types();
  expect(wrongTypes).toContain('help_count_together');
  const wrong = h.sent.find((e) => e.type === 'answer');
  expect(wrong).toMatchObject({ value: 12, correct: false, helpShown: false, problemKey: 'add:8+5' });
  expect(h.fv.played.some((e) => e.t === 'countTogether')).toBe(true);
  expect((h.ctl.state() as BaseState).phase).toBe('ask'); // 같이 센 뒤 같은 선택지로 돌아온다
  expect(h.sent.some((e) => e.type === 'answer' && e['correct'] === true)).toBe(false);

  h.ctl.answer(13);
  const right = h.sent.filter((e) => e.type === 'answer').at(-1) as Event;
  expect(right).toMatchObject({ value: 13, correct: true, helpShown: true });
  expect(right['msSinceProblemStart']).toBeGreaterThan(0);
  await tick();
  expect(h.lines.some((l) => l.includes('13'))).toBe(true); // 식 풀이가 말풍선에 나온다
  h.ctl.dispose();
});

test('controller: 한 번에 맞히면 answer helpShown:false, 이어서 새 문제가 시작된다', async () => {
  const h = harness();
  h.ctl.start();
  fillFrame(h);
  await tick();
  h.ctl.answer(13);
  await tick(12);
  expect(h.sent.find((e) => e.type === 'answer')).toMatchObject({ correct: true, helpShown: false });
  const starts = h.sent.filter((e) => e.type === 'problem_start');
  expect(starts.map((e) => e['problemKey'])).toEqual(['add:8+5', 'add:9+4']);
  expect(h.api.progress).toHaveBeenCalled();
  h.ctl.dispose();
});

test('controller: 같은 시점에 중복 입력(질문 단계가 아닌 때의 답)은 이벤트를 만들지 않는다', async () => {
  const h = harness();
  h.ctl.start();
  await tick();
  h.ctl.answer(13); // 아직 틀을 채우지 않음 → reducer가 무시
  h.ctl.intent({ t: 'drop', pieceId: 'nope', at: { x: 0, y: 0 } });
  expect(h.types()).toEqual(['step_start', 'problem_start']);
  h.ctl.dispose();
});

test('controller: 블록을 놓으면 drag_drop 이벤트가 남는다', async () => {
  const h = harness();
  h.ctl.start();
  h.ctl.intent({ t: 'drop', pieceId: 'l0', at: { x: 40, y: 40 } });
  const d = h.sent.find((e) => e.type === 'drag_drop');
  expect(d).toMatchObject({ pieceId: 'l0', x: 40, y: 40, snapped: false });
  h.ctl.dispose();
});

test('controller: "다른 문제" → problem_skip 이벤트, 새 문제 키가 다르고 answer 이벤트 없음', async () => {
  const h = harness({ problems: [P1, P1, P2] }); // 첫 새 문제가 같은 키면 다시 뽑는다
  h.ctl.start();
  await tick();
  h.ctl.skip();
  await tick();
  const skip = h.sent.find((e) => e.type === 'problem_skip');
  expect(skip).toMatchObject({ problemKey: 'add:8+5' });
  const starts = h.sent.filter((e) => e.type === 'problem_start');
  expect(starts).toHaveLength(2);
  expect(starts[1]!['problemKey']).toBe('add:9+4');
  expect(starts[1]!['problemKey']).not.toBe(problemKey(P1));
  expect(h.types()).not.toContain('answer');
  h.ctl.dispose();
});

test('controller: skip 중이던 효과 재생은 새 문제에 손대지 않는다(세대 표)', async () => {
  const h = harness();
  let release: () => void = () => {};
  h.fv.view.play = (e) => { h.fv.played.push(e); return new Promise<void>((r) => { release = r; }); };
  h.ctl.start();
  await tick();
  h.ctl.skip();
  await tick();
  const lenAfterSkip = h.sent.length;
  release();
  await tick();
  expect(h.sent.length).toBe(lenAfterSkip);
  expect((h.ctl.state() as BaseState & { problem: Problem }).problem).toMatchObject({ a: 9, b: 4 });
  h.ctl.dispose();
});

test('controller: 서버 progress가 awaitingConfirm이면 explain 화면 요청', async () => {
  const h = harness({ progress: { [step.id]: { stepId: step.id, cleanKeys: ['a', 'b', 'c'], state: 'awaitingConfirm' } } });
  h.ctl.start();
  fillFrame(h);
  await tick();
  h.ctl.answer(13);
  await tick(12);
  expect(h.ui['requestExplain']).toHaveBeenCalledTimes(1);
  expect(h.ui['onStepDone']).not.toHaveBeenCalled();
  h.ctl.dispose();
});

test('controller: 서버 progress가 complete이면(drag) 단계 끝 알림, tap이면 계속 푼다', async () => {
  const complete: ProgressMap = { [step.id]: { stepId: step.id, cleanKeys: ['a', 'b', 'c'], state: 'complete' } };
  const drag = harness({ progress: complete });
  drag.ctl.start();
  fillFrame(drag);
  await tick();
  drag.ctl.answer(13);
  await tick(12);
  expect(drag.ui['onStepDone']).toHaveBeenCalledTimes(1);
  drag.ctl.dispose();

  const tap = harness({ progress: complete, interaction: 'tap' });
  tap.ctl.start();
  fillFrame(tap);
  await tick();
  tap.ctl.answer(13);
  await tick(12);
  expect(tap.ui['onStepDone']).not.toHaveBeenCalled();
  tap.ctl.dispose();
});

test('controller: 설명 모드는 질문도 이벤트도 없다', async () => {
  const h = harness({ explain: true });
  h.ctl.start();
  fillFrame(h);
  await tick();
  expect(h.types()).toEqual([]);
  expect((h.ctl.state() as BaseState).phase).toBe('manipulate');
  expect(h.ui['setChoices']).toHaveBeenLastCalledWith(null);
  h.ctl.dispose();
});

test('controller: 네트워크가 끊겨 progress를 못 받아도 아이 화면은 계속 간다', async () => {
  const h = harness({ progress: new TypeError('Failed to fetch') });
  h.ctl.start();
  fillFrame(h);
  await tick();
  h.ctl.answer(13);
  await tick(12);
  expect(h.ui['onAuthExpired']).not.toHaveBeenCalled();
  expect(h.sent.filter((e) => e.type === 'problem_start')).toHaveLength(2);
  h.ctl.dispose();
});

test('controller: AuthExpiredError → "엄마아빠를 불러주세요" 화면 요청, "다시 열기"는 location.reload', async () => {
  const h = harness({ progress: new AuthExpiredError() });
  h.ctl.start();
  fillFrame(h);
  await tick();
  h.ctl.answer(13);
  await tick(12);
  expect(h.ui['onAuthExpired']).toHaveBeenCalledTimes(1);
  expect(h.types()).toContain('answer'); // 기록은 그대로 outbox에 있다
  h.ctl.dispose();

  const shown: Array<{ title: string; buttonLabel: string; onButton: () => void }> = [];
  const reload = vi.fn();
  const gate = createAuthGate({ show: (v) => shown.push(v), reload });
  gate.trip();
  gate.trip(); // 두 번 불려도 화면은 한 번
  expect(shown).toHaveLength(1);
  expect(shown[0]!.title).toBe('엄마아빠를 불러주세요');
  expect(shown[0]!.buttonLabel).toBe('다시 열기');
  expect(reload).not.toHaveBeenCalled();
  shown[0]!.onButton();
  expect(reload).toHaveBeenCalledTimes(1);
});

test('controller: 새 문제마다 view.reset(problemKey)를 render보다 먼저 부른다(조각 id가 같아도 새 문제로 알린다)', async () => {
  const h = harness();
  h.ctl.start();
  await tick();
  expect(h.fv.resets).toEqual(['add:8+5']);
  expect(h.fv.order.slice(0, 2)).toEqual(['reset:add:8+5', 'render']);
  fillFrame(h);
  await tick();
  h.ctl.answer(13);
  await tick(12);
  expect(h.fv.resets).toEqual(['add:8+5', 'add:9+4']);
  const second = h.fv.order.indexOf('reset:add:9+4');
  expect(h.fv.order[second + 1]).toBe('render');
  h.ctl.dispose();
});

test('controller: "다른 문제"도 reset으로 알리고, 푸는 도중 render만 불릴 때는 reset이 늘지 않는다', async () => {
  const h = harness({ problems: [P1, P2] });
  h.ctl.start();
  await tick();
  h.ctl.intent({ t: 'drop', pieceId: 'l0', at: { x: 40, y: 40 } });
  expect(h.fv.resets).toEqual(['add:8+5']);
  h.ctl.skip();
  await tick();
  expect(h.fv.resets).toEqual(['add:8+5', 'add:9+4']);
  h.ctl.dispose();
});
