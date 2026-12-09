// cross-ten (math.b2.s3): a = 막대 ⌊a/10⌋개 + 10칸 틀에 낱개 a mod 10개, b = 낱개 더미. b를 틀로 끌어 10을 넘기면
// 막대로 묶이고 틀이 비며, 남은 낱개를 이어 놓으면 합이 막대 몇 개·낱개 몇 개인지 묻는다.
import type { Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, Phase, PieceView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, judgeByCounting, linesOf, occupiedBy, placeOnSlots, resumeAsk } from './flow.js';
import { bundleFrame, createFrame, fixedUnits, FRAME_SIZE, isFull, looseHome, rodHome } from './frame.js';

type AddProblem = Extract<Problem, { kind: 'add' }>;
export interface CrossTenState extends BaseState<AddProblem> {
  pieces: PieceView[];
  rods: number; // 지금까지 있는 막대 수(막대 id 발급용)
}

const SLOTS: SlotView[] = createFrame('f', { x: 0, y: 0 });
const MAX_SUM = 39; // 뷰의 블록 한도(낱개 40개, 막대 4개) 안

const varsOf = (p: AddProblem): Record<string, number> => ({ a: p.a, b: p.b, sum: p.sum, tens: Math.floor(p.sum / 10), ones: p.sum % 10 });

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): CrossTenState {
  if (problem.kind !== 'add') throw new Error(`cross-ten: add 문제가 아니다: ${problem.kind}`);
  const { a, b, sum } = problem;
  const aOnes = a % 10;
  if (a < 10 || aOnes === 0 || aOnes + b < FRAME_SIZE || sum > MAX_SUM) {
    throw new Error(`cross-ten: 조건(a ≥ 10, 낱개가 있고 낱개+b ≥ 10, 합 ≤ ${MAX_SUM})에 맞지 않는다: ${a}+${b}`);
  }
  if (problem.tensChoices === undefined || problem.onesChoices === undefined) throw new Error('cross-ten: 자리별 선택지(tensChoices·onesChoices)가 없다');
  const rods: PieceView[] = Array.from({ length: Math.floor(a / 10) }, (_, i) => ({ id: `r${i}`, kind: 'rod', slot: null, home: rodHome(i), fixed: true }));
  const loose: PieceView[] = Array.from({ length: b }, (_, i) => ({ id: `l${i}`, kind: 'unit', slot: null, home: looseHome(i), fixed: false, added: true }));
  return {
    problem,
    phase: 'manipulate',
    explain: opts.explain ?? false,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: opts.explain ? 'explain' : 'intro', vars: varsOf(problem) }],
    pieces: [...rods, ...fixedUnits('a', SLOTS, aOnes), ...loose],
    rods: rods.length,
  };
}

function drop(state: CrossTenState, pieceId: string, at: Vec2): CrossTenState {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (state.phase !== 'manipulate' || piece === undefined || piece.fixed) return state;

  const placed = placeOnSlots(state.pieces, SLOTS, pieceId, at);
  if (placed.effect.t === 'return') return { ...state, pieces: placed.pieces, effects: [...state.effects, placed.effect] };
  let pieces = placed.pieces;
  const effects: Effect[] = [...state.effects, placed.effect];
  let rods = state.rods;
  let phase: Phase = state.phase;

  let bundledNow = false;
  if (isFull(SLOTS, occupiedBy(pieces))) {
    bundledNow = true;
    const bundled = bundleFrame(pieces, SLOTS, rods, rodHome(rods));
    pieces = bundled.pieces;
    rods += 1;
    effects.push(bundled.effect);
  }
  // 한 번 묶은 뒤 b를 모두 놓았으면(틀에 남은 것이 있든 없든) 합을 묻는다.
  if (!state.explain && remainingOf(pieces).length === 0 && rods > Math.floor(state.problem.a / 10)) {
    phase = 'ask';
    effects.push({ t: 'say', line: 'askParts', vars: varsOf(state.problem) });
  } else if (!state.explain && bundledNow) {
    // 묶였는데 b의 낱개가 남았다: 이어 옮기라고 알리고 남은 낱개를 잠깐 강조한다(안내가 없으면 끝난 줄 알고 멈춘다).
    effects.push({ t: 'say', line: 'keepGoing', vars: varsOf(state.problem) }, { t: 'highlight', ids: remainingOf(pieces).map((p) => p.id) });
  }
  return { ...state, pieces, rods, phase, effects };
}

/** 묶인 뒤 아직 칸에 없는 b의 낱개(바닥에 놓았다 돌아온 것 포함). */
const remainingOf = (pieces: PieceView[]): PieceView[] => pieces.filter((p) => p.kind === 'unit' && !p.fixed && p.slot === null);

/** 아이가 가만히 있을 때: 남은 낱개를 빈 칸에 칸 순서대로 놓고 질문으로 간다. 묶은 뒤 manipulate가 아니면 그대로. */
function autoPlace(state: CrossTenState): CrossTenState {
  const remaining = remainingOf(state.pieces);
  if (state.phase !== 'manipulate' || state.explain || state.rods <= Math.floor(state.problem.a / 10) || remaining.length === 0) return state;
  const taken = occupiedBy(state.pieces);
  const free = SLOTS.filter((s) => !taken.has(s.id));
  const to = new Map(remaining.map((p, i) => [p.id, free[i]?.id ?? null]));
  if ([...to.values()].includes(null)) return state; // 빈 칸이 모자라면(조건상 없다) 건드리지 않는다
  const effects: Effect[] = [
    ...state.effects,
    ...remaining.map((p): Effect => ({ t: 'snap', pieceId: p.id, slot: to.get(p.id) as string })),
    { t: 'say', line: 'askParts', vars: varsOf(state.problem) },
  ];
  return { ...state, phase: 'ask', pieces: state.pieces.map((p) => (to.has(p.id) ? { ...p, slot: to.get(p.id) as string } : p)), effects };
}

function reduce(state: CrossTenState, action: Action): CrossTenState {
  switch (action.t) {
    case 'drop':
      return drop(state, action.pieceId, action.at);
    case 'answer':
      return judgeByCounting(state, action.value, varsOf(state.problem));
    case 'helpDone':
      return resumeAsk(state, { t: 'say', line: 'askParts', vars: varsOf(state.problem) });
    case 'autoPlace':
      return autoPlace(state);
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // tap, submit: 이 활동은 쓰지 않는다
      return state;
  }
}

function lineVars(problem: Problem, opts: { explain: boolean }): LineVarsEntry[] {
  if (problem.kind !== 'add') throw new Error(`cross-ten: add 문제가 아니다: ${problem.kind}`);
  return linesOf(varsOf(problem), ...(opts.explain ? ['explain'] : ['intro', 'keepGoing', 'askParts', 'equation', 'help']));
}

export const crossTen: ActivityDef<CrossTenState> = {
  type: 'cross-ten',
  supportsTap: false,
  init,
  reduce,
  lineVars,
  pieces: (s) => s.pieces,
  slots: () => SLOTS,
};
