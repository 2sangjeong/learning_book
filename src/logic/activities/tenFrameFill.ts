// ten-frame-fill (math.b1.s2): 10칸 틀에 a개가 채워져 있고, 낱개를 끌어 틀을 채운 뒤 몇 개를 더 넣었는지 묻는다.
import { readNumber } from '../korean.js';
import type { Answer, Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, PieceView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, judge, linesOf, occupiedBy, placeOnSlots, resumeAsk } from './flow.js';
import { createFrame, fixedUnits, isFull } from './frame.js';

type FillProblem = Extract<Problem, { kind: 'fill' }>;
export interface TenFrameFillState extends BaseState<FillProblem> {
  pieces: PieceView[];
}

const SLOTS: SlotView[] = createFrame('f', { x: 0, y: 0 });
const LOOSE_COUNT = 10; // a가 얼마든 모자라지 않게 낱개는 항상 10개
const LOOSE_HOME_X = 6.5; // 낱개 홈: 틀 오른쪽 2줄 × 5칸, 홈 i = (6.5 + i % 5, floor(i / 5))
const LOOSE_COLS = 5;

const varsOf = (p: FillProblem): Record<string, number> => ({ a: p.a, answer: p.answer });
const slotIndex = (id: string | null): number => SLOTS.findIndex((s) => s.id === id);

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): TenFrameFillState {
  if (problem.kind !== 'fill') throw new Error(`ten-frame-fill: fill 문제가 아니다: ${problem.kind}`);
  if (problem.a < 1 || problem.a > 9) throw new Error(`ten-frame-fill: a는 1..9여야 한다: ${problem.a}`);
  const loose: PieceView[] = Array.from({ length: LOOSE_COUNT }, (_, i) => ({
    id: `l${i}`,
    kind: 'unit',
    slot: null,
    home: { x: LOOSE_HOME_X + (i % LOOSE_COLS), y: Math.floor(i / LOOSE_COLS) } satisfies Vec2,
    fixed: false,
    added: true,
  }));
  return {
    problem,
    phase: 'manipulate',
    explain: opts.explain ?? false,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: 'intro', vars: varsOf(problem) }],
    pieces: [...fixedUnits('a', SLOTS, problem.a), ...loose],
  };
}

function drop(state: TenFrameFillState, pieceId: string, at: Vec2): TenFrameFillState {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (state.phase !== 'manipulate' || piece === undefined || piece.fixed) return state;

  const placed = placeOnSlots(state.pieces, SLOTS, pieceId, at);
  const effects: Effect[] = [...state.effects, placed.effect];
  if (placed.effect.t === 'snap' && !state.explain && isFull(SLOTS, occupiedBy(placed.pieces))) {
    effects.push({ t: 'say', line: 'ask', vars: varsOf(state.problem) });
    return { ...state, pieces: placed.pieces, phase: 'ask', effects };
  }
  return { ...state, pieces: placed.pieces, effects };
}

/** 틀에 넣은 낱개(fixed 제외)를 칸 순서대로 하나, 둘, 셋… 하며 센다. */
function countTogether(state: TenFrameFillState): Effect {
  const added = state.pieces.filter((p) => !p.fixed && p.slot !== null).sort((p, q) => slotIndex(p.slot) - slotIndex(q.slot));
  return { t: 'countTogether', spoken: added.map((_, i) => readNumber(i + 1, 'native')), highlight: added.map((p) => p.id) };
}

function answer(state: TenFrameFillState, value: Answer): TenFrameFillState {
  const vars = varsOf(state.problem);
  return judge(state, value, {
    right: [{ t: 'showEquation', line: 'equation', vars }],
    help: [{ t: 'say', line: 'help', vars }, countTogether(state)],
  });
}

function reduce(state: TenFrameFillState, action: Action): TenFrameFillState {
  switch (action.t) {
    case 'drop':
      return drop(state, action.pieceId, action.at);
    case 'answer':
      return answer(state, action.value);
    case 'helpDone':
      return resumeAsk(state, { t: 'say', line: 'ask', vars: varsOf(state.problem) });
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // tap, submit: 이 활동은 쓰지 않는다
      return state;
  }
}

function lineVars(problem: Problem, opts: { explain: boolean }): LineVarsEntry[] {
  if (problem.kind !== 'fill') throw new Error(`ten-frame-fill: fill 문제가 아니다: ${problem.kind}`);
  return linesOf(varsOf(problem), 'intro', ...(opts.explain ? [] : ['ask', 'equation', 'help']));
}

export const tenFrameFill: ActivityDef<TenFrameFillState> = {
  type: 'ten-frame-fill',
  supportsTap: false,
  init,
  reduce,
  lineVars,
  pieces: (s) => s.pieces,
  slots: () => SLOTS,
};
