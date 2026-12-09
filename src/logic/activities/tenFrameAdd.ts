// ten-frame-add (math.b2.s2): 10칸 틀에 a개가 채워져 있고, 낱개 b개를 끌어 10을 만든 뒤 합을 묻는다.
import type { Answer, Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, Phase, PieceView, SlotView, Vec2 } from './contract.js';
import { bundleFrame, createFrame, fixedUnits, isFull } from './frame.js';
import { consumeEffects, judgeByCounting, linesOf, occupiedBy, placeOnSlots, resumeAsk } from './flow.js';

type AddProblem = Extract<Problem, { kind: 'add' }>;
export interface TenFrameAddState extends BaseState<AddProblem> {
  pieces: PieceView[];
  rods: number; // 지금까지 만든 막대 수(막대 id 발급용)
}

const FRAME_PREFIX = 'f';
const FRAME_ORIGIN: Vec2 = { x: 0, y: 0 };
const SLOTS: SlotView[] = createFrame(FRAME_PREFIX, FRAME_ORIGIN);
const LOOSE_HOME_X = 6.5; // 낱개 홈: (6.5 + i, 0.5)
const LOOSE_HOME_Y = 0.5;
const ROD_HOME: Vec2 = { x: -2, y: 0.5 };

function varsOf(p: AddProblem): Record<string, number> {
  return { a: p.a, b: p.b, sum: p.sum, fill: 10 - p.a, rest: p.sum - 10 };
}

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): TenFrameAddState {
  if (problem.kind !== 'add') throw new Error(`ten-frame-add: add 문제가 아니다: ${problem.kind}`);
  if (problem.a < 1 || problem.a > 9 || problem.a + problem.b <= 10) {
    throw new Error(`ten-frame-add: 10을 넘기는 a(1..9)+b가 아니다: ${problem.a}+${problem.b}`);
  }
  const fixed = fixedUnits('a', SLOTS, problem.a);
  const loose: PieceView[] = Array.from({ length: problem.b }, (_, i) => ({
    id: `l${i}`,
    kind: 'unit',
    slot: null,
    home: { x: LOOSE_HOME_X + i, y: LOOSE_HOME_Y },
    fixed: false,
    added: true,
  }));
  return {
    problem,
    phase: 'manipulate',
    explain: opts.explain ?? false,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: 'intro', vars: varsOf(problem) }],
    pieces: [...fixed, ...loose],
    rods: 0,
  };
}

function drop(state: TenFrameAddState, pieceId: string, at: Vec2): TenFrameAddState {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (state.phase !== 'manipulate' || piece === undefined || piece.fixed) return state;

  const placed = placeOnSlots(state.pieces, SLOTS, pieceId, at);
  if (placed.effect.t === 'return') return { ...state, pieces: placed.pieces, effects: [...state.effects, placed.effect] };
  let pieces = placed.pieces;
  const effects: Effect[] = [...state.effects, placed.effect];
  let rods = state.rods;
  let phase: Phase = state.phase;

  if (isFull(SLOTS, occupiedBy(pieces))) {
    const bundled = bundleFrame(pieces, SLOTS, rods, ROD_HOME);
    pieces = bundled.pieces;
    rods += 1;
    effects.push(bundled.effect);
    if (!state.explain) {
      phase = 'ask';
      effects.push({ t: 'say', line: 'ask', vars: varsOf(state.problem) });
    }
  }
  return { ...state, pieces, rods, phase, effects };
}

function answer(state: TenFrameAddState, value: Answer): TenFrameAddState {
  return judgeByCounting(state, value, varsOf(state.problem));
}

function reduce(state: TenFrameAddState, action: Action): TenFrameAddState {
  switch (action.t) {
    case 'drop':
      return drop(state, action.pieceId, action.at);
    case 'answer':
      return answer(state, action.value);
    case 'helpDone':
      return resumeAsk(state, { t: 'say', line: 'ask', vars: varsOf(state.problem) });
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // tap, submit: 이 활동은 쓰지 않는다
      return state;
  }
}

function lineVars(problem: Problem, opts: { explain: boolean }): LineVarsEntry[] {
  if (problem.kind !== 'add') throw new Error(`ten-frame-add: add 문제가 아니다: ${problem.kind}`);
  return linesOf(varsOf(problem), 'intro', ...(opts.explain ? [] : ['ask', 'equation', 'help']));
}

export const tenFrameAdd: ActivityDef<TenFrameAddState> = {
  type: 'ten-frame-add',
  supportsTap: false,
  init,
  reduce,
  lineVars,
  pieces: (s) => s.pieces,
  slots: () => SLOTS,
};
