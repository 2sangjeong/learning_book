// make-groups (math.b4.s1): 낱개 n개를 k개씩 접시에 담고, 몇 묶음인지 묻는다.
// 접시는 하나로 시작해 찬 접시가 생길 때마다 다음 접시가 하나 생긴다(최대 m개). 찬 접시의 블록은 묶음으로 고정된다.
import type { Answer, Problem } from '../problem.js';
import type { ActivityDef, Effect, LineVarsEntry, PieceView, PlateView, SlotView, Vec2 } from './contract.js';
import { judge, linesOf } from './flow.js';
import {
  assertPlateProblem,
  countPlates,
  fullPlates,
  GROUP_WORDS,
  groupsVars,
  pileEmpty,
  pileUnits,
  placeFlow,
  plateCenter,
  plateReduce,
  plateSlots,
  plateView,
  plateZone,
  type PlateState,
} from './plateCore.js';

const NAME = 'make-groups';

/** 지금 보이는 접시 수: 찬 접시 + 새 접시 하나(최대 m개). */
const shown = (pieces: PieceView[], k: number, m: number): number => Math.min(m, fullPlates(pieces, k).length + 1);

function slotsOf(s: PlateState): SlotView[] {
  const { k, m } = s.problem;
  return Array.from({ length: shown(s.pieces, k, m) }, (_, i) => plateSlots(i, k)).flat();
}

function platesOf(s: PlateState): PlateView[] {
  const { k, m } = s.problem;
  const full = new Set(fullPlates(s.pieces, k));
  return Array.from({ length: shown(s.pieces, k, m) }, (_, i) => plateView(`plate:${i}`, plateCenter(i), k, full.has(i) ? 'done' : 'open', true));
}

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): PlateState {
  assertPlateProblem(NAME, problem);
  return {
    problem,
    phase: 'manipulate',
    explain: opts.explain ?? false,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: 'intro', vars: groupsVars(problem) }],
    pieces: pileUnits(problem.n, false),
    warned: false,
  };
}

/** 낱개를 놓는다: 빈 칸 가까이면 붙고, 아니면 더미 제자리로. 접시가 차면 블록이 고정되고 다음 접시가 생기며, 더미가 비면 묻는다. */
function drop(state: PlateState, pieceId: string, at: Vec2): PlateState {
  const flow = placeFlow(state, pieceId, at, slotsOf(state));
  if (flow === null) return state;
  const next: PlateState = { ...state, pieces: flow.pieces, effects: flow.effects };
  if (!flow.snapped || !pileEmpty(next.pieces)) return next;
  return { ...next, phase: 'ask', effects: [...next.effects, { t: 'say', line: 'ask', vars: groupsVars(state.problem) } as Effect] };
}

function answer(state: PlateState, value: Answer): PlateState {
  const vars = groupsVars(state.problem);
  const plates = fullPlates(state.pieces, state.problem.k);
  return judge(state, value, {
    right: [{ t: 'showEquation', line: 'equation', vars }],
    help: [{ t: 'say', line: 'help', vars }, countPlates(plates, GROUP_WORDS)],
  });
}

function lineVars(problem: Problem): LineVarsEntry[] {
  assertPlateProblem(NAME, problem);
  return linesOf(groupsVars(problem), 'intro', 'ask', 'equation', 'help');
}

export const makeGroups: ActivityDef<PlateState> = {
  type: 'make-groups',
  supportsTap: false,
  init,
  reduce: (s, a) => plateReduce(s, a, { drop, answer, ask: { t: 'say', line: 'ask', vars: groupsVars(s.problem) } }),
  lineVars,
  pieces: (s) => s.pieces,
  slots: slotsOf,
  plates: platesOf,
};
