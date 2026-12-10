// build-groups (math.b4.s3, 핵심): "k개씩 m묶음을 만들어 볼까?" — 낱개를 9칸 접시 5개에 마음대로 담고 "다 했어요"를 누른다.
// 블록이 든 접시가 정확히 m개이고 모두 k개일 때만 묻는다(ask). 아니면 X 없이 접시마다 하나부터 같이 세고, 접시 수를 센 뒤 만들기로 돌아간다.
// 더미는 목표(n)보다 3개 많다: 낱개를 다 쓰면 맞는 것이 아니라, 접시마다 k개인지가 맞는 것이다. 블록은 고정되지 않는다.
import { judgeAnswer, type Answer, type GroupsProblem, type Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, PieceView, PlateView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, judge, linesOf, resumeAsk } from './flow.js';
import {
  assertPlateProblem,
  countPlates,
  dropOnPlates,
  GROUP_WORDS,
  groupsVars,
  MAX_PLATES,
  nativeWords,
  pileUnits,
  plateCenter,
  plateCounts,
  plateOf,
  plateSlots,
  plateView,
  plateZone,
} from './plateCore.js';

const NAME = 'build-groups';
const CELLS = 9; // 접시 하나의 칸(3×3, 칸 표시는 그리지 않는다)
const EXTRA = 3; // 더미는 목표보다 이만큼 더 많다
const MAX_N = 25; // 더미 n + 3 ≤ 28(4줄)

export interface BuildGroupsState extends BaseState<GroupsProblem> {
  pieces: PieceView[];
}

const SLOTS: SlotView[] = Array.from({ length: MAX_PLATES }, (_, i) => plateSlots(i, CELLS)).flat();
const PLATES: PlateView[] = Array.from({ length: MAX_PLATES }, (_, i) => plateView(plateZone(i), plateCenter(i), CELLS, 'open', false));

/** 식 줄의 변수: m이 3·4·5 이상이면 " + k"가 한 번씩 더 붙는다(r3·r4·r5). */
const buildVars = (p: GroupsProblem): Record<string, number> => ({ ...groupsVars(p), r3: p.m >= 3 ? 1 : 0, r4: p.m >= 4 ? 1 : 0, r5: p.m >= 5 ? 1 : 0 });
const askLine = (p: GroupsProblem): Effect => ({ t: 'say', line: 'ask', vars: buildVars(p) });
const submittedAnswer = (s: BuildGroupsState): Answer => ({ plates: plateCounts(s.pieces) });

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): BuildGroupsState {
  assertPlateProblem(NAME, problem);
  if (problem.n > MAX_N) throw new Error(`${NAME}: n은 ${MAX_N} 이하여야 한다(범위): ${problem.n}`);
  const explain = opts.explain ?? false;
  return {
    problem,
    phase: 'manipulate',
    explain,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: explain ? 'explain' : 'intro', vars: buildVars(problem) }],
    pieces: pileUnits(problem.n + EXTRA, false),
  };
}

function drop(state: BuildGroupsState, pieceId: string, at: Vec2): BuildGroupsState {
  if (state.phase !== 'manipulate') return state;
  const placed = dropOnPlates(state.pieces, SLOTS, pieceId, at);
  if (placed === null) return state;
  return { ...state, pieces: placed.pieces, effects: [...state.effects, placed.effect] };
}

/** 블록이 든 접시들(접시 번호순)과 그 블록 id(칸 번호순) */
function platesWithBlocks(pieces: PieceView[]): Array<{ plate: number; ids: string[] }> {
  const cell = (p: PieceView): number => Number(/s(\d+)$/.exec(p.slot ?? '')?.[1] ?? -1);
  const byPlate = new Map<number, PieceView[]>();
  for (const p of pieces) {
    const i = plateOf(p.slot);
    if (i !== null) byPlate.set(i, [...(byPlate.get(i) ?? []), p]);
  }
  return [...byPlate.entries()].sort(([a], [b]) => a - b).map(([plate, ps]) => ({ plate, ids: ps.sort((x, y) => cell(x) - cell(y)).map((p) => p.id) }));
}

/** 접시 사이마다 쉬는 박자: 두 번째 접시부터 시작하는 낱말 번호 */
function startsOf(groups: Array<{ ids: string[] }>): number[] {
  const starts: number[] = [];
  let at = 0;
  for (const g of groups.slice(0, -1)) starts.push((at += g.ids.length));
  return starts;
}

/** 틀린 "다 했어요": 접시마다 하나부터 다시 세고, 이어서 접시를 한 묶음·두 묶음…으로 센다. */
function submit(state: BuildGroupsState): BuildGroupsState {
  const groups = platesWithBlocks(state.pieces);
  if (state.phase !== 'manipulate' || state.explain || groups.length === 0) return state; // 놓은 것이 없으면 센 것도 없다
  if (judgeAnswer(state.problem, submittedAnswer(state))) return { ...state, phase: 'ask', effects: [...state.effects, askLine(state.problem)] };
  const vars = buildVars(state.problem);
  return {
    ...state,
    phase: 'helping',
    helpUsed: true,
    effects: [
      ...state.effects,
      { t: 'say', line: 'help', vars },
      { t: 'countTogether', spoken: groups.flatMap((g) => nativeWords(g.ids.length)), highlight: groups.flatMap((g) => g.ids), groupStarts: startsOf(groups) },
      countPlates(groups.map((g) => g.plate), GROUP_WORDS),
    ],
  };
}

/** 맞게 만든 뒤 틀린 합 카드: 접시마다 낱개를 누적으로 센다(접시 사이 쉼). */
function answer(state: BuildGroupsState, value: Answer): BuildGroupsState {
  const vars = buildVars(state.problem);
  const groups = platesWithBlocks(state.pieces);
  const ids = groups.flatMap((g) => g.ids);
  return judge(state, value, {
    right: [{ t: 'showEquation', line: 'equation', vars }],
    help: [{ t: 'say', line: 'help', vars }, { t: 'countTogether', spoken: nativeWords(ids.length), highlight: ids, groupStarts: startsOf(groups) }],
  });
}

/** 도움이 끝나면: 합 카드에서 왔으면(만든 것이 맞다) 다시 묻고, "다 했어요"에서 왔으면 intro를 다시 말하고 만들기로 돌아간다(블록은 그대로). */
function helpDone(state: BuildGroupsState): BuildGroupsState {
  if (state.phase !== 'helping') return state;
  if (judgeAnswer(state.problem, submittedAnswer(state))) return resumeAsk(state, askLine(state.problem));
  return { ...state, phase: 'manipulate', effects: [...state.effects, { t: 'say', line: 'intro', vars: buildVars(state.problem) }] };
}

function reduce(state: BuildGroupsState, action: Action): BuildGroupsState {
  switch (action.t) {
    case 'drop':
      return drop(state, action.pieceId, action.at);
    case 'submit':
      return submit(state);
    case 'answer':
      return answer(state, action.value);
    case 'helpDone':
      return helpDone(state);
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // tap, autoPlace: 이 활동은 쓰지 않는다
      return state;
  }
}

function lineVars(problem: Problem, opts: { explain: boolean }): LineVarsEntry[] {
  assertPlateProblem(NAME, problem);
  return linesOf(buildVars(problem), ...(opts.explain ? ['explain'] : ['intro', 'ask', 'equation', 'help']));
}

export const buildGroups: ActivityDef<BuildGroupsState> = {
  type: 'build-groups',
  supportsTap: false,
  submits: true,
  init,
  reduce,
  lineVars,
  pieces: (s) => s.pieces,
  slots: () => SLOTS,
  plates: () => PLATES,
  submittedAnswer,
};
