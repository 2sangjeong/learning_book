// times-of (math.b4.s4): 파란 기준 접시(블록 k개)만큼씩 더미 n개를 접시에 담고, n이 k의 몇 배인지 묻는다.
// 빈 k칸 접시 5개가 처음부터 있다. 더미가 비었는데 덜 찬 접시가 있으면 묻지 않고 "접시를 꽉 채워 볼까?"를 한 번 말한다.
import type { Answer, Problem } from '../problem.js';
import type { ActivityDef, LineVarsEntry, PieceView, PlateView, SlotView, Vec2 } from './contract.js';
import { judge, linesOf } from './flow.js';
import {
  assertPlateProblem,
  countPlates,
  fullPlates,
  groupsVars,
  hasPartialPlate,
  MAX_PLATES,
  nativeWords,
  pileEmpty,
  pileUnits,
  placeFlow,
  PLATE_ZONE_REF,
  plateCenter,
  plateReduce,
  plateSlots,
  plateView,
  plateZone,
  refSlots,
  REF_CENTER,
  type PlateState,
} from './plateCore.js';

const NAME = 'times-of';

function platesAt(k: number): SlotView[] {
  return Array.from({ length: MAX_PLATES }, (_, i) => plateSlots(i, k)).flat();
}
const slotsOf = (s: PlateState): SlotView[] => [...refSlots(s.problem.k), ...platesAt(s.problem.k)];

function platesOf(s: PlateState): PlateView[] {
  const { k } = s.problem;
  const full = new Set(fullPlates(s.pieces, k));
  return [
    plateView(PLATE_ZONE_REF, REF_CENTER, k, 'reference', true),
    ...Array.from({ length: MAX_PLATES }, (_, i) => plateView(plateZone(i), plateCenter(i), k, full.has(i) ? 'done' : 'open', true)),
  ];
}

/** 기준 접시의 블록 k개(고정, 기존 색) */
const baseUnits = (k: number): PieceView[] => refSlots(k).map((s, j) => ({ id: `b${j}`, kind: 'unit' as const, slot: s.id, home: { ...s.center }, fixed: true }));

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): PlateState {
  assertPlateProblem(NAME, problem);
  return {
    problem,
    phase: 'manipulate',
    explain: opts.explain ?? false,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: 'intro', vars: groupsVars(problem) }],
    pieces: [...baseUnits(problem.k), ...pileUnits(problem.n, true)],
    warned: false,
  };
}

function drop(state: PlateState, pieceId: string, at: Vec2): PlateState {
  const { k } = state.problem;
  const flow = placeFlow(state, pieceId, at, platesAt(k)); // 기준 접시의 칸에는 놓을 수 없다
  if (flow === null) return state;
  const next: PlateState = { ...state, pieces: flow.pieces, effects: flow.effects };
  if (!flow.snapped || !pileEmpty(next.pieces)) return next;
  const vars = groupsVars(state.problem);
  if (!hasPartialPlate(next.pieces, k)) return { ...next, phase: 'ask', effects: [...next.effects, { t: 'say', line: 'ask', vars }] };
  if (next.warned) return next;
  return { ...next, warned: true, effects: [...next.effects, { t: 'say', line: 'fillPlates', vars }] };
}

function answer(state: PlateState, value: Answer): PlateState {
  const vars = groupsVars(state.problem);
  return judge(state, value, {
    right: [{ t: 'showEquation', line: 'equation', vars }],
    // 파란 기준 접시를 한 번 강조한 뒤 채운 접시만 센다(파란 접시는 세지 않는다)
    help: [{ t: 'say', line: 'help', vars }, { t: 'highlight', ids: [PLATE_ZONE_REF] }, countPlates(fullPlates(state.pieces, state.problem.k), nativeWords(MAX_PLATES))],
  });
}

function lineVars(problem: Problem): LineVarsEntry[] {
  assertPlateProblem(NAME, problem);
  return linesOf(groupsVars(problem), 'intro', 'fillPlates', 'ask', 'equation', 'help');
}

export const timesOf: ActivityDef<PlateState> = {
  type: 'times-of',
  supportsTap: false,
  init,
  reduce: (s, a) => plateReduce(s, a, { drop, answer, ask: { t: 'say', line: 'ask', vars: groupsVars(s.problem) } }),
  lineVars,
  pieces: (s) => s.pieces,
  slots: slotsOf,
  plates: platesOf,
};
