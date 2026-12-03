// count-objects (math.b1.s1): 흩어진 낱개를 한 줄 10칸에 하나씩 놓으며 세고 몇 개인지 답한다(count).
// 두 더미 중 더 많은 쪽을 누른다(compare). 줄 놓기는 drag(drop)와 tap(다음 빈 칸으로 자동 이동)을 모두 받는다.
import { readNumber } from '../korean.js';
import type { Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, PieceView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, judge, linesOf, occupiedBy, resumeAsk } from './flow.js';
import { createFrame, FRAME_SIZE } from './frame.js';
import { snapTarget } from './snap.js';

type CountProblem = Extract<Problem, { kind: 'count' }>;
type CompareProblem = Extract<Problem, { kind: 'compare' }>;
export interface CountObjectsState extends BaseState<CountProblem | CompareProblem> {
  pieces: PieceView[];
}

const MIN = 1;
const MAX = 10;
const ROW_PREFIX = 'row';
/** 줄: 한 줄 10칸, x 0..9, y 0. */
const SLOTS: SlotView[] = createFrame(ROW_PREFIX, { x: 0, y: 0 }, FRAME_SIZE);
/** 흩어진 낱개의 홈: 줄 위쪽, 이웃과 1.0보다 멀고 어느 칸에서도 1.0보다 멀다. 난수 없이 고정한 흩뜨림. */
const SCATTER_Y = [0, 0.9, 0.3, 1.2, 0.6, 1.0, 0.1, 0.8, 0.4, 1.1];
const SCATTER_X = 0.2;
const SCATTER_Y0 = 2.6;
/** 더미: 5열 격자. 왼쪽은 x 0..4, 오른쪽은 x 6..10. */
const PILE_COLS = 5;
const RIGHT_PILE_X = 6;

/** 더미 조각 id는 L0.., R0..이다. 더미 조각이 아니면 null. */
export function pileOf(pieceId: string): 'left' | 'right' | null {
  if (pieceId.startsWith('L')) return 'left';
  if (pieceId.startsWith('R')) return 'right';
  return null;
}

const varsOf = (p: CountProblem | CompareProblem): Record<string, number> =>
  p.kind === 'count' ? { n: p.n } : { left: p.left, right: p.right };

/** countTick 줄의 vars: 줄에 k번째로 놓았다. */
const tickVars = (n: number, k: number): Record<string, number> => ({ k, n });

const inRange = (n: number): boolean => Number.isInteger(n) && n >= MIN && n <= MAX;

function pile(prefix: string, n: number, x0: number): PieceView[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i}`,
    kind: 'unit',
    slot: null,
    home: { x: x0 + (i % PILE_COLS), y: Math.floor(i / PILE_COLS) },
    fixed: true,
  }));
}

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): CountObjectsState {
  const explain = opts.explain ?? false;
  if (problem.kind === 'count') {
    if (!inRange(problem.n)) throw new Error(`count-objects: 개수는 ${MIN}..${MAX}이어야 한다: ${problem.n}`);
    const pieces: PieceView[] = Array.from({ length: problem.n }, (_, i) => ({
      id: `c${i}`,
      kind: 'unit',
      slot: null,
      home: { x: SCATTER_X + i, y: SCATTER_Y0 + (SCATTER_Y[i] as number) },
      fixed: false,
    }));
    return {
      problem,
      phase: 'manipulate',
      explain,
      helpUsed: false,
      result: null,
      effects: [{ t: 'say', line: 'intro', vars: varsOf(problem) }],
      pieces,
    };
  }
  if (problem.kind !== 'compare') throw new Error(`count-objects: count·compare 문제가 아니다: ${problem.kind}`);
  if (!inRange(problem.left) || !inRange(problem.right)) {
    throw new Error(`count-objects: 더미는 ${MIN}..${MAX}개여야 한다: ${problem.left}, ${problem.right}`);
  }
  if (problem.left === problem.right) throw new Error(`count-objects: 두 더미 개수는 서로 달라야 한다: ${problem.left}`);
  const vars = varsOf(problem);
  const effects: Effect[] = [{ t: 'say', line: 'introCompare', vars }];
  if (!explain) effects.push({ t: 'say', line: 'askCompare', vars });
  return {
    problem,
    phase: explain ? 'manipulate' : 'ask',
    explain,
    helpUsed: false,
    result: null,
    effects,
    pieces: [...pile('L', problem.left, 0), ...pile('R', problem.right, RIGHT_PILE_X)],
  };
}

/** 낱개를 칸에 놓는다. 줄에 새로 들어온 낱개마다 줄에 놓인 개수를 센다(countTick). 다 놓으면 ask. */
function place(state: CountObjectsState, piece: PieceView, slot: string): CountObjectsState {
  const pieces = state.pieces.map((p) => (p.id === piece.id ? { ...p, slot } : p));
  const effects: Effect[] = [...state.effects];
  if (piece.slot === null) {
    // 칸만 옮긴 경우는 새로 센 것이 아니다. 말을 먼저 내야 낱개가 움직이는 동안 읽힌다.
    const k = pieces.filter((p) => p.slot !== null).length;
    effects.push({ t: 'say', line: 'countTick', vars: tickVars((state.problem as CountProblem).n, k) });
  }
  effects.push({ t: 'snap', pieceId: piece.id, slot });
  const done = pieces.every((p) => p.slot !== null);
  if (done && !state.explain) {
    effects.push({ t: 'say', line: 'ask', vars: varsOf(state.problem) });
    return { ...state, pieces, effects, phase: 'ask' };
  }
  return { ...state, pieces, effects };
}

function movable(state: CountObjectsState, pieceId: string): PieceView | null {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (state.phase !== 'manipulate' || state.problem.kind !== 'count' || piece === undefined || piece.fixed) return null;
  return piece;
}

function drop(state: CountObjectsState, pieceId: string, at: Vec2): CountObjectsState {
  const piece = movable(state, pieceId);
  if (piece === null) return state;
  const target = snapTarget(at, SLOTS, occupiedBy(state.pieces, pieceId));
  if (target === null) {
    const pieces = state.pieces.map((p) => (p.id === pieceId ? { ...p, slot: null } : p));
    return { ...state, pieces, effects: [...state.effects, { t: 'return', pieceId }] };
  }
  return place(state, piece, target);
}

/** 누른 낱개를 다음 빈 칸으로 보낸다. 이미 줄에 놓은 낱개는 무시한다. */
function tap(state: CountObjectsState, pieceId: string): CountObjectsState {
  const piece = movable(state, pieceId);
  if (piece === null || piece.slot !== null) return state;
  const used = occupiedBy(state.pieces);
  const next = SLOTS.find((s) => !used.has(s.id));
  return next === undefined ? state : place(state, piece, next.id);
}

/** 같이 세기: count는 줄의 칸 순서로 하나..n, compare는 두 더미를 각각 하나부터. */
function countTogether(state: CountObjectsState): Effect {
  const groups: PieceView[][] =
    state.problem.kind === 'count'
      ? [state.pieces.filter((p) => p.slot !== null).sort((p, q) => SLOTS.findIndex((s) => s.id === p.slot) - SLOTS.findIndex((s) => s.id === q.slot))]
      : [state.pieces.filter((p) => pileOf(p.id) === 'left'), state.pieces.filter((p) => pileOf(p.id) === 'right')];
  return {
    t: 'countTogether',
    spoken: groups.flatMap((g) => g.map((_, i) => readNumber(i + 1, 'native'))),
    highlight: groups.flatMap((g) => g.map((p) => p.id)),
  };
}

function reduce(state: CountObjectsState, action: Action): CountObjectsState {
  switch (action.t) {
    case 'drop':
      return drop(state, action.pieceId, action.at);
    case 'tap':
      return tap(state, action.pieceId);
    case 'answer': {
      const vars = varsOf(state.problem);
      return judge(state, action.value, { right: [], help: [{ t: 'say', line: 'help', vars }, countTogether(state)] });
    }
    case 'helpDone':
      return resumeAsk(state, { t: 'say', line: state.problem.kind === 'count' ? 'ask' : 'askCompare', vars: varsOf(state.problem) });
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // submit: 이 활동은 쓰지 않는다
      return state;
  }
}

function lineVars(problem: Problem, opts: { explain: boolean }): LineVarsEntry[] {
  if (problem.kind === 'count') {
    const ticks = Array.from({ length: problem.n }, (_, i) => ({ line: 'countTick', vars: tickVars(problem.n, i + 1) }));
    const vars = varsOf(problem);
    return [...linesOf(vars, 'intro'), ...ticks, ...(opts.explain ? [] : linesOf(vars, 'ask', 'help'))];
  }
  if (problem.kind !== 'compare') throw new Error(`count-objects: count·compare 문제가 아니다: ${problem.kind}`);
  return linesOf(varsOf(problem), 'introCompare', ...(opts.explain ? [] : ['askCompare', 'help']));
}

export const countObjects: ActivityDef<CountObjectsState> = {
  type: 'count-objects',
  supportsTap: true,
  init,
  reduce,
  lineVars,
  pieces: (s) => s.pieces,
  slots: (s) => (s.problem.kind === 'count' ? SLOTS : []),
};
