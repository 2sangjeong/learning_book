// to-equation (math.b2.s4): 그림(왼쪽 a = 막대 + 낱개, 오른쪽 b = 낱개)을 보고 식 카드를 고른 뒤 합 카드를 고른다.
// 조작할 블록은 없다. 묻는 단계(askStage)가 식 → 합으로 바뀌며 phase는 계속 ask다.
import type { Answer, Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, PictureScene, PieceView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, countTwoGroups, judge, linesOf, resumeAsk } from './flow.js';
import { judgeAnswer } from '../problem.js';
import { equationScene, layoutEquation } from './equationLayout.js';

type EqProblem = Extract<Problem, { kind: 'equation' }>;
export interface ToEquationState extends BaseState<EqProblem> {
  pieces: PieceView[];
  askStage: 'equation' | 'sum';
}

const MAX_SUM = 39; // 그림 범위(막대 3개) 안

const varsOf = (p: EqProblem): Record<string, number> => ({ a: p.a, b: p.b, sum: p.sum });
const unitsOf = (prefix: string, at: Vec2[]): PieceView[] => at.map((home, i) => ({ id: `${prefix}${i}`, kind: 'unit' as const, slot: null, home, fixed: true }));
const leftOf = (pieces: PieceView[]): PieceView[] => pieces.filter((p) => p.id.startsWith('a'));
const rightOf = (pieces: PieceView[]): PieceView[] => pieces.filter((p) => p.id.startsWith('b'));

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): ToEquationState {
  if (problem.kind !== 'equation') throw new Error(`to-equation: equation 문제가 아니다: ${problem.kind}`);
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

/** 같이 세기: 앞 칸을 다 센 뒤 쉬고(groupStarts) 뒤 칸을 센다. */
function countGroups(left: PieceView[], right: PieceView[], carry: boolean): Effect {
  const c = countTwoGroups(left, right, carry);
  return { ...c, groupStarts: [left.length] };
}

function answer(state: ToEquationState, value: Answer): ToEquationState {
  const vars = varsOf(state.problem);
  const isCard = typeof value === 'object' && 'a' in value;
  if (state.phase !== 'ask' || isCard !== (state.askStage === 'equation')) return state; // 그 단계의 카드 모양이 아니면 무시한다
  const left = leftOf(state.pieces);
  const right = rightOf(state.pieces);
  if (state.askStage === 'sum') {
    return judge(state, value, {
      right: [{ t: 'showEquation', line: 'equation', vars }],
      help: [{ t: 'say', line: 'help', vars }, countGroups(left, right, true)],
    });
  }
  if (!judgeAnswer(state.problem, value)) {
    return judge(state, value, { right: [], help: [{ t: 'say', line: 'help', vars }, countGroups(left, right, false)] });
  }
  return { ...state, askStage: 'sum', effects: [...state.effects, { t: 'say', line: 'ask', vars }] };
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

/** 칸·기호는 처음부터, 앞 수·뒤 수는 식 카드를 맞힌 뒤, 합은 합을 맞힌 뒤에 보인다. */
function scene(state: ToEquationState): PictureScene {
  return equationScene(state.problem.a, state.problem.b, { numbers: state.askStage === 'sum', sum: state.result !== null });
}

/** explain 여부와 상관없다: 처음부터 ask다. */
function lineVars(problem: Problem): LineVarsEntry[] {
  if (problem.kind !== 'equation') throw new Error(`to-equation: equation 문제가 아니다: ${problem.kind}`);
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
