// to-equation (math.b2.s4): 그림(왼쪽 a = 막대 + 낱개, 오른쪽 b = 낱개)을 보고 식 카드를 고른 뒤 합 카드를 고른다.
// 조작할 블록은 없다. 묻는 단계(askStage)가 식 → 합으로 바뀌며 phase는 계속 ask다.
import type { Answer, Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, LineVarsEntry, PieceView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, countTwoGroups, judge, linesOf, resumeAsk } from './flow.js';
import { judgeAnswer } from '../problem.js';

type EqProblem = Extract<Problem, { kind: 'equation' }>;
export interface ToEquationState extends BaseState<EqProblem> {
  pieces: PieceView[];
  askStage: 'equation' | 'sum';
}

const MAX_SUM = 39; // 그림 범위(막대 3개) 안
const MAT_Y = 4.5; // 막대(길이 10)가 y -0.5..9.5에 놓이는 가운데 줄
const ROD_PITCH = 1.5;
const LEFT_ONES_X = 4; // 왼쪽 낱개: 2줄 × 5칸 (x 4..8, y 4..5)
const RIGHT_ONES_X = 11.5; // 오른쪽 낱개: 2줄 × 5칸, 왼쪽 그림과 한 칸 넘게 떨어진다
const ONES_COLS = 5;

const rodCenter = (i: number): Vec2 => ({ x: i * ROD_PITCH, y: MAT_Y });
const onesCenter = (x0: number, i: number): Vec2 => ({ x: x0 + (i % ONES_COLS), y: MAT_Y - 0.5 + Math.floor(i / ONES_COLS) });

const varsOf = (p: EqProblem): Record<string, number> => ({ a: p.a, b: p.b, sum: p.sum });
const units = (prefix: string, x0: number, n: number): PieceView[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, kind: 'unit' as const, slot: null, home: onesCenter(x0, i), fixed: true }));
const leftOf = (pieces: PieceView[]): PieceView[] => pieces.filter((p) => p.id.startsWith('a'));
const rightOf = (pieces: PieceView[]): PieceView[] => pieces.filter((p) => p.id.startsWith('b'));

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): ToEquationState {
  if (problem.kind !== 'equation') throw new Error(`to-equation: equation 문제가 아니다: ${problem.kind}`);
  if (problem.a < 1 || problem.b < 1 || problem.sum > MAX_SUM) {
    throw new Error(`to-equation: 범위(a, b ≥ 1, 합 ≤ ${MAX_SUM})를 벗어났다: ${problem.a}+${problem.b}`);
  }
  const rods: PieceView[] = Array.from({ length: Math.floor(problem.a / 10) }, (_, i) => ({ id: `ar${i}`, kind: 'rod', slot: null, home: rodCenter(i), fixed: true }));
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
    pieces: [...rods, ...units('au', LEFT_ONES_X, problem.a % 10), ...units('bu', RIGHT_ONES_X, problem.b)],
  };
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
      help: [{ t: 'say', line: 'help', vars }, countTwoGroups(left, right, true)],
    });
  }
  if (!judgeAnswer(state.problem, value)) {
    return judge(state, value, { right: [], help: [{ t: 'say', line: 'help', vars }, countTwoGroups(left, right, false)] });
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
};
