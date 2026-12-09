// combine (math.b2.s1): a는 막대 + 낱개(고정), b는 낱개 더미. b를 하나씩 a의 낱개 자리로 끌어 놓고,
// 놓을 때마다 a에서 이어 센다(12+3: 열셋, 열넷, 열다섯). 다 놓으면 합을 묻는다.
// noCrossTen 문제만 온다(a의 낱개 + b ≤ 9): 낱개 칸 10개가 넘치거나 막대로 묶일 일이 없다.
import type { Answer, Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, Phase, PieceView, SlotView, Vec2 } from './contract.js';
import { createFrame, fixedUnits } from './frame.js';
import { consumeEffects, countRodsThenUnits, judge, linesOf, placeOnSlots, resumeAsk } from './flow.js';

type AddProblem = Extract<Problem, { kind: 'add' }>;
export interface CombineState extends BaseState<AddProblem> {
  pieces: PieceView[];
}

const MAT_Y = 4.5; // 막대(길이 10)가 y -0.5..9.5에 놓이는 가운데 줄
const ROD_PITCH = 1.5;
const ONES_ORIGIN: Vec2 = { x: 4, y: 4 }; // 낱개 자리: 2줄 × 5칸 (x 4..8, y 4..5)
const LOOSE_COLS = 3;
const SLOTS: SlotView[] = createFrame('o', ONES_ORIGIN);

const rodHome = (i: number): Vec2 => ({ x: i * ROD_PITCH, y: MAT_Y });
const looseHome = (i: number): Vec2 => ({ x: 10.5 + (i % LOOSE_COLS), y: ONES_ORIGIN.y + Math.floor(i / LOOSE_COLS) });

/** 뷰가 화면 범위를 잡을 때 쓴다. */
export const layout = { rodHome, looseHome } as const;

const varsOf = (p: AddProblem, k = p.a): Record<string, number> => ({ a: p.a, b: p.b, sum: p.sum, k });

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): CombineState {
  if (problem.kind !== 'add') throw new Error(`combine: add 문제가 아니다: ${problem.kind}`);
  if (problem.a < 1 || problem.b < 1 || (problem.a % 10) + problem.b > 9) {
    throw new Error(`combine: 낱개가 9를 넘지 않는 a+b(b ≥ 1)가 아니다: ${problem.a}+${problem.b}`);
  }
  const rods: PieceView[] = Array.from({ length: Math.floor(problem.a / 10) }, (_, i) => ({
    id: `ar${i}`,
    kind: 'rod',
    slot: null,
    home: rodHome(i),
    fixed: true,
  }));
  const loose: PieceView[] = Array.from({ length: problem.b }, (_, i) => ({ id: `l${i}`, kind: 'unit', slot: null, home: looseHome(i), fixed: false, added: true }));
  return {
    problem,
    phase: 'manipulate',
    explain: opts.explain ?? false,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: 'intro', vars: varsOf(problem) }],
    pieces: [...rods, ...fixedUnits('a', SLOTS, problem.a % 10), ...loose],
  };
}

const placedCount = (pieces: PieceView[]): number => pieces.filter((p) => !p.fixed && p.slot !== null).length;

function drop(state: CombineState, pieceId: string, at: Vec2): CombineState {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (state.phase !== 'manipulate' || piece === undefined || piece.fixed) return state;

  const placed = placeOnSlots(state.pieces, SLOTS, pieceId, at);
  const effects: Effect[] = [...state.effects, placed.effect];
  let phase: Phase = state.phase;
  // 더미에서 새로 놓았을 때만 센다: 이미 놓은 낱개를 옮기거나 빼내면 소리가 나지 않는다.
  if (placed.effect.t === 'snap' && piece.slot === null) {
    const k = state.problem.a + placedCount(placed.pieces);
    effects.push({ t: 'say', line: 'countTick', vars: varsOf(state.problem, k) });
    if (placedCount(placed.pieces) === state.problem.b && !state.explain) {
      phase = 'ask';
      effects.push({ t: 'say', line: 'ask', vars: varsOf(state.problem) });
    }
  }
  return { ...state, pieces: placed.pieces, phase, effects };
}

function answer(state: CombineState, value: Answer): CombineState {
  const vars = varsOf(state.problem);
  return judge(state, value, {
    right: [{ t: 'showEquation', line: 'equation', vars }],
    help: [{ t: 'say', line: 'help', vars }, countRodsThenUnits(state.pieces)],
  });
}

function reduce(state: CombineState, action: Action): CombineState {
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
  if (problem.kind !== 'add') throw new Error(`combine: add 문제가 아니다: ${problem.kind}`);
  const ticks = Array.from({ length: problem.b }, (_, i) => ({ line: 'countTick', vars: varsOf(problem, problem.a + i + 1) }));
  const vars = varsOf(problem);
  return [...linesOf(vars, 'intro'), ...ticks, ...(opts.explain ? [] : linesOf(vars, 'ask', 'equation', 'help'))];
}

export const combine: ActivityDef<CombineState> = {
  type: 'combine',
  supportsTap: false,
  init,
  reduce,
  lineVars,
  pieces: (s) => s.pieces,
  slots: () => SLOTS,
};
