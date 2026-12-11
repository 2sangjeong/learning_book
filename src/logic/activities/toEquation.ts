// to-equation (math.b2.s4): 그림(왼쪽 a = 막대 + 낱개, 오른쪽 b = 낱개)을 보고 식 카드를 고른 뒤 합 카드를 고른다.
// op '-'(math.b3.s4): 그림 칸 하나에 a개를 그리고 덜어 낼 b개에 빗금(takenAway)을 쳐 보여 준다. 식 → 차 흐름은 같다.
// op 'x'(math.b4.s5): 접시 m개를 둥근 칸으로 한 줄, 칸마다 점 k개를 보여 준다. 식 카드 대신 "□개씩 □묶음" 두 줄 카드로 k·m을 고르고(답 { a: k, b: m, op: 'x' }),
// 맞히면 "네 개씩 세 묶음은 사의 세 배, 사 곱하기 삼"(readTimes)을 읽고 "4 × 3은 얼마일까?"로 곱을 묻는다(M8.1 §1.3).
// 조작할 블록은 없다. 묻는 단계(askStage)가 식 → 합으로 바뀌며 phase는 계속 ask다.
import { judgeAnswer, MAX_PRODUCT, type Answer, type Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, PictureScene, PieceView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, countRodsThenUnits, countTwoGroups, judge, linesOf, resumeAsk } from './flow.js';
import { equationScene, layoutEquation, layoutSubtraction, layoutTimes, subtractionScene, timesScene } from './equationLayout.js';
import { readNumber } from '../korean.js';
import { GROUP_WORDS } from './plateCore.js';

type EqProblem = Extract<Problem, { kind: 'equation' }>;
export interface ToEquationState extends BaseState<EqProblem> {
  pieces: PieceView[];
  askStage: 'equation' | 'sum';
}

const MAX_SUM = 39; // 그림 범위(막대 3개) 안
const MAX_SUB_A = 30; // 빼기 그림: 수 범위 상한

const isSub = (p: EqProblem): boolean => p.op === '-';
const isTimes = (p: EqProblem): boolean => p.op === 'x';

const varsOf = (p: EqProblem): Record<string, number> => ({ a: p.a, b: p.b, sum: p.sum });
/** 곱하기 식 줄(equation)의 변수: b(묶음 수)가 3·4·5 이상이면 " + a"가 한 번씩 더 붙는다(r3·r4·r5). */
const timesVars = (p: EqProblem): Record<string, number> => ({ ...varsOf(p), r3: p.b >= 3 ? 1 : 0, r4: p.b >= 4 ? 1 : 0, r5: p.b >= 5 ? 1 : 0 });
/** readTimes 줄은 두 수만 읽는다. */
const readVars = (p: EqProblem): Record<string, number> => ({ a: p.a, b: p.b });
const unitsOf = (prefix: string, at: Vec2[]): PieceView[] => at.map((home, i) => ({ id: `${prefix}${i}`, kind: 'unit' as const, slot: null, home, fixed: true }));
const leftOf = (pieces: PieceView[]): PieceView[] => pieces.filter((p) => p.id.startsWith('a'));
const rightOf = (pieces: PieceView[]): PieceView[] => pieces.filter((p) => p.id.startsWith('b'));

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): ToEquationState {
  if (problem.kind !== 'equation') throw new Error(`to-equation: equation 문제가 아니다: ${problem.kind}`);
  if (isSub(problem)) return initSub(problem, opts.explain ?? false);
  if (isTimes(problem)) return initTimes(problem, opts.explain ?? false);
  if (problem.a < 1 || problem.b < 1 || problem.sum > MAX_SUM) {
    throw new Error(`to-equation: 범위(a, b ≥ 1, 합 ≤ ${MAX_SUM})를 벗어났다: ${problem.a}+${problem.b}`);
  }
  const layout = layoutEquation(problem.a, problem.b);
  const rods: PieceView[] = layout.rods.map((home, i) => ({ id: `ar${i}`, kind: 'rod', slot: null, home, fixed: true }));
  const vars = varsOf(problem);
  return {
    problem,
    phase: 'ask',
    askStage: 'equation',
    explain: opts.explain ?? false,
    helpUsed: false,
    result: null,
    effects: [
      { t: 'say', line: 'introPicture', vars },
      { t: 'say', line: 'askEquation', vars },
    ],
    pieces: [...rods, ...unitsOf('au', layout.leftUnits), ...unitsOf('bu', layout.rightUnits)],
  };
}

/** 빼기 그림: 막대(ar) → 풀린 10(at) → 낱개(au) 순서의 조각. 덜어 낼 b개(풀린 10의 끝·낱개의 끝)만 takenAway다. */
function subPieces(a: number, b: number): PieceView[] {
  const l = layoutSubtraction(a, b);
  const unit = (prefix: string, at: Vec2[], struck: number): PieceView[] =>
    at.map((home, i) => ({ id: `${prefix}${i}`, kind: 'unit' as const, slot: null, home, fixed: true, ...(i >= at.length - struck ? { takenAway: true as const } : {}) }));
  const rods: PieceView[] = l.rods.map((home, i) => ({ id: `ar${i}`, kind: 'rod', slot: null, home, fixed: true }));
  return [...rods, ...unit('at', l.ten, l.struck.ten), ...unit('au', l.ones, l.struck.ones)];
}

function initSub(problem: EqProblem, explain: boolean): ToEquationState {
  if (problem.b < 1 || problem.a - problem.b < 1 || problem.a > MAX_SUB_A) {
    throw new Error(`to-equation: 범위(b ≥ 1, 차 ≥ 1, a ≤ ${MAX_SUB_A})를 벗어났다: ${problem.a}-${problem.b}`);
  }
  const vars = varsOf(problem);
  return {
    problem,
    phase: 'ask',
    askStage: 'equation',
    explain,
    helpUsed: false,
    result: null,
    effects: [
      { t: 'say', line: 'introPicture', vars },
      { t: 'say', line: 'askEquation', vars },
    ],
    pieces: subPieces(problem.a, problem.b),
  };
}

/** 곱하기 그림: 접시 i의 점 j는 `p{i}u{j}`(접시마다 같은 앞부분이라 같이 세기에서 그 접시의 칸을 강조한다). */
function initTimes(problem: EqProblem, explain: boolean): ToEquationState {
  // 묶음 수는 묶음 낱말(한 묶음…다섯 묶음)로 셀 수 있는 만큼(틀린 묶음 수의 도움)
  if (problem.a < 2 || problem.b < 2 || problem.b > GROUP_WORDS.length || problem.a * problem.b > MAX_PRODUCT || problem.sum !== problem.a * problem.b) {
    throw new Error(`to-equation: 범위(a, b ≥ 2, b ≤ ${GROUP_WORDS.length}, 곱 ≤ ${MAX_PRODUCT})를 벗어났다: ${problem.a}x${problem.b} = ${problem.sum}`);
  }
  const vars = varsOf(problem);
  const layout = layoutTimes(problem.a, problem.b);
  return {
    problem,
    phase: 'ask',
    askStage: 'equation',
    explain,
    helpUsed: false,
    result: null,
    effects: [
      { t: 'say', line: 'introPicture', vars },
      { t: 'say', line: 'askEquation', vars },
    ],
    pieces: layout.dots.flatMap((dots, i) => dots.map((home, j) => ({ id: `p${i}u${j}`, kind: 'unit' as const, slot: null, home, fixed: true }))),
  };
}

/** 곱하기 같이 세기: 낱개를 처음부터 끝까지 누적(하나, 둘…)으로 세고, 접시 하나를 다 센 뒤마다 쉰다(groupStarts). */
function countTimes(pieces: PieceView[], perPlate: number): Effect {
  return {
    t: 'countTogether',
    spoken: pieces.map((_, i) => readNumber(i + 1, 'native')),
    highlight: pieces.map((p) => p.id),
    groupStarts: Array.from({ length: pieces.length / perPlate - 1 }, (_, i) => (i + 1) * perPlate),
  };
}

/**
 * 곱하기 두 수 오답 도움(M8.1 §1.3): "개씩"(a)이 틀렸으면 첫 접시의 점을 하나부터 세고(강조 p0u{j}),
 * "묶음"(b)이 틀렸으면 접시를 "한 묶음, 두 묶음…"으로 센다(강조 p{i}u: 그림 칸 p{i}의 접두사라 칸 테두리만 켜진다, 접시마다 쉼).
 * 둘 다 틀렸으면 두 셈을 한 번에 차례로(사이 쉼). 두 수가 맞고 op만 다르면(두 줄 카드로는 나오지 않는 답) 점을 모두 센다.
 */
function countTimesParts(pieces: PieceView[], p: EqProblem, value: { a: number; b: number }): Effect {
  const dots = value.a !== p.a ? pieces.filter((x) => x.id.startsWith('p0u')).map((x) => x.id) : [];
  const plates = value.b !== p.b ? Array.from({ length: p.b }, (_, i) => `p${i}u`) : [];
  if (dots.length === 0 && plates.length === 0) return countTimes(pieces, p.a);
  return {
    t: 'countTogether',
    spoken: [...dots.map((_, i) => readNumber(i + 1, 'native')), ...GROUP_WORDS.slice(0, plates.length)],
    highlight: [...dots, ...plates],
    groupStarts: [...(dots.length > 0 && plates.length > 0 ? [dots.length] : []), ...plates.slice(1).map((_, i) => dots.length + i + 1)],
  };
}

/** 빼기 같이 세기: a 전체(막대 → 풀린 10 → 낱개)를 누적해 센 뒤 쉬고, 빗금 친 b개를 하나부터 센다. */
function countSubAll(pieces: PieceView[]): Effect {
  const c = countTwoGroups(pieces, pieces.filter((p) => p.takenAway === true), false);
  return { ...c, groupStarts: [pieces.length] };
}

/** 같이 세기: 앞 칸을 다 센 뒤 쉬고(groupStarts) 뒤 칸을 센다. */
function countGroups(left: PieceView[], right: PieceView[], carry: boolean): Effect {
  const c = countTwoGroups(left, right, carry);
  return { ...c, groupStarts: [left.length] };
}

function answer(state: ToEquationState, value: Answer): ToEquationState {
  const vars = varsOf(state.problem);
  const isCard = typeof value === 'object' && 'a' in value;
  if (state.phase !== 'ask' || isCard !== (state.askStage === 'equation')) return state; // 그 단계의 카드 모양이 아니면 무시한다
  const sub = isSub(state.problem);
  const times = isTimes(state.problem);
  const left = leftOf(state.pieces);
  const right = rightOf(state.pieces);
  if (state.askStage === 'sum') {
    // 빼기: 빗금 없는 것(남는 것)만 막대 → 낱개 누적으로 센다. 곱하기: 점을 처음부터 누적으로 세고 접시 사이에서 쉰다.
    const count = times
      ? countTimes(state.pieces, state.problem.a)
      : sub
        ? countRodsThenUnits(state.pieces.filter((p) => p.takenAway !== true))
        : countGroups(left, right, true);
    return judge(state, value, {
      right: [{ t: 'showEquation', line: 'equation', vars: times ? timesVars(state.problem) : vars }],
      help: [{ t: 'say', line: 'help', vars }, count],
    });
  }
  if (!judgeAnswer(state.problem, value)) {
    const count = times ? countTimesParts(state.pieces, state.problem, value as { a: number; b: number }) : sub ? countSubAll(state.pieces) : countGroups(left, right, false);
    return judge(state, value, { right: [], help: [{ t: 'say', line: 'help', vars }, count] });
  }
  // 곱하기는 두 수를 맞히면 "네 개씩 세 묶음은 사의 세 배, 사 곱하기 삼"을 읽어 주고 곱을 묻는다.
  const read: Effect[] = times ? [{ t: 'say', line: 'readTimes', vars: readVars(state.problem) }] : [];
  return { ...state, askStage: 'sum', effects: [...state.effects, ...read, { t: 'say', line: 'ask', vars }] };
}

function reduce(state: ToEquationState, action: Action): ToEquationState {
  switch (action.t) {
    case 'answer':
      return answer(state, action.value);
    case 'helpDone':
      return resumeAsk(state, { t: 'say', line: state.askStage === 'equation' ? 'askEquation' : 'ask', vars: varsOf(state.problem) });
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // drop, tap, submit: 이 활동은 쓰지 않는다
      return state;
  }
}

/** 칸·기호는 처음부터, 앞 수·뒤 수는 식 카드를 맞힌 뒤, 합은 합을 맞힌 뒤에 보인다(빼기는 칸 아래 "a − b"). */
function scene(state: ToEquationState): PictureScene {
  const shown = { numbers: state.askStage === 'sum', sum: state.result !== null };
  if (isSub(state.problem)) return subtractionScene(state.problem.a, state.problem.b, shown);
  if (isTimes(state.problem)) return timesScene(state.problem.a, state.problem.b, shown);
  return equationScene(state.problem.a, state.problem.b, shown);
}

/** explain 여부와 상관없다: 처음부터 ask다. */
function lineVars(problem: Problem): LineVarsEntry[] {
  if (problem.kind !== 'equation') throw new Error(`to-equation: equation 문제가 아니다: ${problem.kind}`);
  if (isTimes(problem)) {
    const vars = varsOf(problem);
    return [...linesOf(vars, 'introPicture', 'askEquation'), { line: 'readTimes', vars: readVars(problem) }, ...linesOf(vars, 'ask'), { line: 'equation', vars: timesVars(problem) }, ...linesOf(vars, 'help')];
  }
  return linesOf(varsOf(problem), 'introPicture', 'askEquation', 'ask', 'equation', 'help');
}

export const toEquation: ActivityDef<ToEquationState> = {
  type: 'to-equation',
  supportsTap: false,
  init,
  reduce,
  lineVars,
  pieces: (s) => s.pieces,
  slots: (): SlotView[] => [],
  scene,
};
