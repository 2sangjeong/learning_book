// bundle-ten (math.b1.s3): 낱개 n개를 10칸 틀에 10개씩 채워 막대로 묶고, 막대 몇 개·낱개 몇 개인지 묻는다.
import type { Answer, Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, Phase, PieceView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, countRodsThenUnits, judge, occupiedBy, placeOnSlots, resumeAsk } from './flow.js';
import { bundleFrame, createFrame, FRAME_SIZE, isFull } from './frame.js';

type BundleProblem = Extract<Problem, { kind: 'bundle' }>;
export interface BundleTenState extends BaseState<BundleProblem> {
  pieces: PieceView[];
  rods: number; // 지금까지 만든 막대 수(막대 id 발급용)
}

const SLOTS: SlotView[] = createFrame('f', { x: 0, y: 0 });
const MIN_N = FRAME_SIZE; // 한 번은 묶어야 한다
const MAX_N = 39; // 뷰의 블록 한도(낱개 40개, 막대 4개) 안
const LOOSE_HOME_X = 6.5; // 낱개 홈과 낱개 자리: 틀 오른쪽 5칸 너비, 홈 i = (6.5 + i % 5, floor(i / 5))
const LOOSE_COLS = 5;
const ROD_HOME_X = -2; // 막대 홈: 틀 왼쪽에서 막대마다 1.5칸씩 더 왼쪽
const ROD_GAP = 1.5;
const ROD_HOME_Y = 0.5;

/** i번째 막대의 홈(막대는 로직 y 방향으로 길다). 뷰도 화면 범위를 잡을 때 쓴다. */
export const rodHome = (i: number): Vec2 => ({ x: ROD_HOME_X - i * ROD_GAP, y: ROD_HOME_Y });
const looseHome = (i: number): Vec2 => ({ x: LOOSE_HOME_X + (i % LOOSE_COLS), y: Math.floor(i / LOOSE_COLS) });

const varsOf = (p: BundleProblem): Record<string, number> => ({ n: p.n, tens: p.tens, ones: p.ones });

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): BundleTenState {
  if (problem.kind !== 'bundle') throw new Error(`bundle-ten: bundle 문제가 아니다: ${problem.kind}`);
  if (!Number.isInteger(problem.n) || problem.n < MIN_N || problem.n > MAX_N) {
    throw new Error(`bundle-ten: n은 ${MIN_N}..${MAX_N}여야 한다: ${problem.n}`);
  }
  const explain = opts.explain ?? false;
  return {
    problem,
    phase: 'manipulate',
    explain,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: explain ? 'explain' : 'intro', vars: varsOf(problem) }],
    pieces: Array.from({ length: problem.n }, (_, i) => ({ id: `l${i}`, kind: 'unit', slot: null, home: looseHome(i), fixed: false })),
    rods: 0,
  };
}

/** 남은 낱개(10개 미만)를 낱개 자리 앞쪽부터 차례로 정렬한다. */
function alignOnes(pieces: PieceView[]): PieceView[] {
  let j = 0;
  return pieces.map((p) => (p.kind === 'unit' ? { ...p, home: looseHome(j++) } : p));
}

function drop(state: BundleTenState, pieceId: string, at: Vec2): BundleTenState {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (state.phase !== 'manipulate' || piece === undefined || piece.fixed) return state;

  const placed = placeOnSlots(state.pieces, SLOTS, pieceId, at);
  const effects: Effect[] = [...state.effects, placed.effect];
  if (placed.effect.t === 'return' || !isFull(SLOTS, occupiedBy(placed.pieces))) {
    return { ...state, pieces: placed.pieces, effects };
  }

  const bundled = bundleFrame(placed.pieces, SLOTS, state.rods, rodHome(state.rods));
  effects.push(bundled.effect);
  let pieces = bundled.pieces;
  let phase: Phase = state.phase;
  if (pieces.filter((p) => p.kind === 'unit').length < FRAME_SIZE) {
    pieces = alignOnes(pieces);
    if (!state.explain) {
      phase = 'ask';
      effects.push({ t: 'say', line: 'askParts', vars: varsOf(state.problem) });
    }
  }
  return { ...state, pieces, rods: state.rods + 1, phase, effects };
}

function answer(state: BundleTenState, value: Answer): BundleTenState {
  const vars = varsOf(state.problem);
  return judge(state, value, {
    right: [{ t: 'showEquation', line: 'equation', vars }],
    help: [{ t: 'say', line: 'help', vars }, countRodsThenUnits(state.pieces)],
  });
}

function reduce(state: BundleTenState, action: Action): BundleTenState {
  switch (action.t) {
    case 'drop':
      return drop(state, action.pieceId, action.at);
    case 'answer':
      return answer(state, action.value);
    case 'helpDone':
      return resumeAsk(state, { t: 'say', line: 'askParts', vars: varsOf(state.problem) });
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // tap, submit: 이 활동은 쓰지 않는다
      return state;
  }
}

export const bundleTen: ActivityDef<BundleTenState> = {
  type: 'bundle-ten',
  supportsTap: false,
  init,
  reduce,
  pieces: (s) => s.pieces,
  slots: () => SLOTS,
};
