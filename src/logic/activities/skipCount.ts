// skip-count (math.b4.s2): 채운 접시 m개(블록 k개씩, 고정)를 하나씩 눌러 k씩 뛰어 세고, 모두 몇 개인지 묻는다.
// 10씩은 접시 대신 고정 막대 m개를 누른다. 접시(막대)마다 한 번만 세며, 누른 순서대로 누적 합(둘, 넷, 여섯)을 말한다.
// 블록·막대 id: 접시 g의 블록 `g{g}u{j}`(칸 `p{g}s{j}`), 막대 `r{g}`. 누르기 입력은 { t: 'tap' }이고 끌 수 있는 조각은 없다.
import { readNumber } from '../korean.js';
import type { Answer, GroupsProblem, Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, PieceView, PlateView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, judge, linesOf, resumeAsk } from './flow.js';
import { assertPlateProblem, groupsVars, MAX_PLATES, plateCenter, PLATE_PITCH, plateSlots, plateView, plateZone } from './plateCore.js';

const NAME = 'skip-count';
const MAX_K = 10; // 뛰어 세기는 2·5·10씩(접시는 k칸이고, 10씩은 막대)
const ROD_GAP = 1.5; // 1–3권 막대 자리(rodHome)와 같은 간격
const ROD_Y = 0.5;
/** 막대 묶음의 가로 가운데: 뛰어 세기 뷰의 최대 배치(접시 0 ~ 접시 4, 원판 반지름은 양쪽이 같다; 기준 접시 없음)의 가운데라 화면 가운데에 온다. */
const ROD_MID_X = ((MAX_PLATES - 1) * PLATE_PITCH) / 2;

export interface SkipCountState extends BaseState<GroupsProblem> {
  pieces: PieceView[];
  /** 센 접시(막대) 번호, 누른 순서대로 */
  counted: number[];
}

const PIECE_GROUP = /^(?:g(\d+)u\d+|r(\d+))$/;
/** 블록·막대 id가 속한 묶음(접시·막대) 번호. 누를 수 있는 조각이 아니면 null. 뷰도 누를 수 있는 조각을 가릴 때 쓴다. */
export function skipGroupOf(pieceId: string): number | null {
  const m = PIECE_GROUP.exec(pieceId);
  return m === null ? null : Number(m[1] ?? m[2]);
}

const usesRods = (p: GroupsProblem): boolean => p.k === MAX_K;
const rodHomeOf = (g: number, m: number): Vec2 => ({ x: ROD_MID_X + (g - (m - 1) / 2) * ROD_GAP, y: ROD_Y });

function slotsOf(s: SkipCountState): SlotView[] {
  const { k, m } = s.problem;
  return usesRods(s.problem) ? [] : Array.from({ length: m }, (_, g) => plateSlots(g, k)).flat();
}

/** 채운 접시는 모두 가득 차 있다. 센 접시는 tone counted, 아직 안 센 접시는 done(색만 다르고 연출은 없다). */
function platesOf(s: SkipCountState): PlateView[] {
  const { k, m } = s.problem;
  return usesRods(s.problem) ? [] : Array.from({ length: m }, (_, g) => plateView(plateZone(g), plateCenter(g), k, s.counted.includes(g) ? 'counted' : 'done', true));
}

function piecesOf(p: GroupsProblem): PieceView[] {
  if (usesRods(p)) return Array.from({ length: p.m }, (_, g) => ({ id: `r${g}`, kind: 'rod' as const, slot: null, home: rodHomeOf(g, p.m), fixed: true }));
  return Array.from({ length: p.m }, (_, g) =>
    plateSlots(g, p.k).map((sl, j) => ({ id: `g${g}u${j}`, kind: 'unit' as const, slot: sl.id, home: { ...sl.center }, fixed: true })),
  ).flat();
}

const tickVars = (p: GroupsProblem, count: number): Record<string, number> => ({ ...groupsVars(p), count });
/** 묶음 g를 강조하는 id: 접시는 `plate:{g}`, 막대는 막대 자신 */
const highlightId = (p: GroupsProblem, g: number): string => (usesRods(p) ? `r${g}` : plateZone(g));

function init(problem: Problem, _opts: { interaction: 'drag' | 'tap'; explain?: boolean }): SkipCountState {
  assertPlateProblem(NAME, problem, MAX_K);
  if (![2, 5, MAX_K].includes(problem.k)) throw new Error(`${NAME}: k는 2·5·10이어야 한다(범위): ${problem.k}`);
  return {
    problem,
    phase: 'manipulate',
    explain: false,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: 'intro', vars: groupsVars(problem) }],
    pieces: piecesOf(problem),
    counted: [],
  };
}

/** 안 센 접시(막대)의 블록을 누르면 그 묶음을 세고 누적 합을 말하며 잠깐 강조한다. 센 것을 다시 누르면 아무 일도 없다. 다 세면 묻는다. */
function tap(state: SkipCountState, pieceId: string): SkipCountState {
  const g = skipGroupOf(pieceId);
  if (state.phase !== 'manipulate' || g === null || g >= state.problem.m || state.counted.includes(g)) return state;
  if (!state.pieces.some((p) => p.id === pieceId)) return state;
  const { problem } = state;
  const counted = [...state.counted, g];
  const effects: Effect[] = [
    ...state.effects,
    { t: 'say', line: 'countTick', vars: tickVars(problem, problem.k * counted.length) },
    { t: 'highlight', ids: [highlightId(problem, g)] },
  ];
  // 센 막대는 조각에 counted만 더한다(id·home·fixed는 그대로라 뷰가 다시 움직이지 않는다)
  const pieces = usesRods(problem) ? state.pieces.map((p) => (skipGroupOf(p.id) === g ? { ...p, counted: true as const } : p)) : state.pieces;
  if (counted.length < problem.m) return { ...state, counted, pieces, effects };
  return { ...state, counted, pieces, phase: 'ask', effects: [...effects, { t: 'say', line: 'ask', vars: groupsVars(problem) }] };
}

/** 오답 도움: 묶음을 차례로 강조하며 누적 합을 다시 센다(묶음마다 새 박자: groupStarts). */
function answer(state: SkipCountState, value: Answer): SkipCountState {
  const { problem } = state;
  const vars = groupsVars(problem);
  const groups = Array.from({ length: problem.m }, (_, g) => g);
  return judge(state, value, {
    right: [{ t: 'showEquation', line: 'equation', vars }],
    help: [
      { t: 'say', line: 'help', vars },
      {
        t: 'countTogether',
        spoken: groups.map((g) => readNumber(problem.k * (g + 1), 'native')),
        highlight: groups.map((g) => highlightId(problem, g)),
        groupStarts: groups.slice(1),
      },
    ],
  });
}

function reduce(state: SkipCountState, action: Action): SkipCountState {
  switch (action.t) {
    case 'tap':
      return tap(state, action.pieceId);
    case 'answer':
      return answer(state, action.value);
    case 'helpDone':
      return resumeAsk(state, { t: 'say', line: 'ask', vars: groupsVars(state.problem) });
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // drop, submit, autoPlace: 끌 조각이 없다
      return state;
  }
}

function lineVars(problem: Problem): LineVarsEntry[] {
  assertPlateProblem(NAME, problem, MAX_K);
  const vars = groupsVars(problem);
  const ticks = Array.from({ length: problem.m }, (_, i) => ({ line: 'countTick', vars: tickVars(problem, problem.k * (i + 1)) }));
  return [...linesOf(vars, 'intro'), ...ticks, ...linesOf(vars, 'ask', 'equation', 'help')];
}

export const skipCount: ActivityDef<SkipCountState> = {
  type: 'skip-count',
  supportsTap: false,
  init,
  reduce,
  lineVars,
  pieces: (s) => s.pieces,
  slots: slotsOf,
  plates: platesOf,
};
