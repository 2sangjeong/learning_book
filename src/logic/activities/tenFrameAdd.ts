// ten-frame-add (math.b2.s2): 10칸 틀에 a개가 채워져 있고, 낱개 b개를 끌어 10을 만든 뒤 합을 묻는다.
import { readNumber } from '../korean.js';
import type { Problem } from '../problem.js';
import { judgeAnswer } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, Phase, PieceView, SlotView, Vec2 } from './contract.js';
import { createFrame, isFull } from './frame.js';
import { snapTarget } from './snap.js';

type AddProblem = Extract<Problem, { kind: 'add' }>;
export interface TenFrameAddState extends BaseState<AddProblem> {
  pieces: PieceView[];
  rods: number; // 지금까지 만든 막대 수(막대 id 발급용)
}

const FRAME_PREFIX = 'f';
const FRAME_ORIGIN: Vec2 = { x: 0, y: 0 };
const SLOTS: SlotView[] = createFrame(FRAME_PREFIX, FRAME_ORIGIN);
const LOOSE_HOME_X = 6.5; // 낱개 홈: (6.5 + i, 0.5)
const LOOSE_HOME_Y = 0.5;
const ROD_HOME: Vec2 = { x: -2, y: 0.5 };

function varsOf(p: AddProblem): Record<string, number> {
  return { a: p.a, b: p.b, sum: p.sum, fill: 10 - p.a, rest: p.sum - 10 };
}

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): TenFrameAddState {
  if (problem.kind !== 'add') throw new Error(`ten-frame-add: add 문제가 아니다: ${problem.kind}`);
  if (problem.a < 1 || problem.a > 9 || problem.a + problem.b <= 10) {
    throw new Error(`ten-frame-add: 10을 넘기는 a(1..9)+b가 아니다: ${problem.a}+${problem.b}`);
  }
  const fixed: PieceView[] = Array.from({ length: problem.a }, (_, i) => ({
    id: `a${i}`,
    kind: 'unit',
    slot: `${FRAME_PREFIX}${i}`,
    home: { ...(SLOTS[i] as SlotView).center },
    fixed: true,
  }));
  const loose: PieceView[] = Array.from({ length: problem.b }, (_, i) => ({
    id: `l${i}`,
    kind: 'unit',
    slot: null,
    home: { x: LOOSE_HOME_X + i, y: LOOSE_HOME_Y },
    fixed: false,
  }));
  return {
    problem,
    phase: 'manipulate',
    explain: opts.explain ?? false,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: 'intro', vars: varsOf(problem) }],
    pieces: [...fixed, ...loose],
    rods: 0,
  };
}

function occupiedBy(pieces: PieceView[], except?: string): Set<string> {
  const s = new Set<string>();
  for (const p of pieces) if (p.slot !== null && p.id !== except) s.add(p.slot);
  return s;
}

function drop(state: TenFrameAddState, pieceId: string, at: Vec2): TenFrameAddState {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (state.phase !== 'manipulate' || piece === undefined || piece.fixed) return state;

  const target = snapTarget(at, SLOTS, occupiedBy(state.pieces, pieceId));
  if (target === null) {
    const pieces = state.pieces.map((p) => (p.id === pieceId ? { ...p, slot: null } : p));
    return { ...state, pieces, effects: [...state.effects, { t: 'return', pieceId }] };
  }
  let pieces = state.pieces.map((p) => (p.id === pieceId ? { ...p, slot: target } : p));
  const effects: Effect[] = [...state.effects, { t: 'snap', pieceId, slot: target }];
  let rods = state.rods;
  let phase: Phase = state.phase;

  if (isFull(SLOTS, occupiedBy(pieces))) {
    const inFrame = pieces
      .filter((p) => p.slot !== null)
      .sort((p, q) => SLOTS.findIndex((s) => s.id === p.slot) - SLOTS.findIndex((s) => s.id === q.slot));
    const ids = new Set(inFrame.map((p) => p.id));
    const rodId = `r${rods}`;
    rods += 1;
    pieces = [
      ...pieces.filter((p) => !ids.has(p.id)),
      { id: rodId, kind: 'rod', slot: null, home: { ...ROD_HOME }, fixed: true },
    ];
    effects.push({ t: 'bundle', pieceIds: inFrame.map((p) => p.id), rodId });
    if (!state.explain) {
      phase = 'ask';
      effects.push({ t: 'say', line: 'ask', vars: varsOf(state.problem) });
    }
  }
  return { ...state, pieces, rods, phase, effects };
}

/** 막대는 열, 스물…, 이어서 낱개를 누적 고유어(열하나, 열둘…)로 센다. */
function countTogether(state: TenFrameAddState): Effect {
  const rods = state.pieces.filter((p) => p.kind === 'rod');
  const units = state.pieces.filter((p) => p.kind === 'unit');
  const spoken: string[] = [];
  const highlight: string[] = [];
  rods.forEach((r, i) => {
    spoken.push(readNumber((i + 1) * 10, 'native'));
    highlight.push(r.id);
  });
  units.forEach((u, j) => {
    spoken.push(readNumber(rods.length * 10 + j + 1, 'native'));
    highlight.push(u.id);
  });
  return { t: 'countTogether', spoken, highlight };
}

function answer(state: TenFrameAddState, value: Parameters<typeof judgeAnswer>[1]): TenFrameAddState {
  if (state.phase !== 'ask') return state;
  const vars = varsOf(state.problem);
  if (judgeAnswer(state.problem, value)) {
    return {
      ...state,
      phase: 'feedback',
      result: { correct: true, clean: !state.helpUsed },
      effects: [...state.effects, { t: 'showEquation', line: 'equation', vars }],
    };
  }
  return {
    ...state,
    phase: 'helping',
    helpUsed: true,
    effects: [...state.effects, { t: 'say', line: 'help', vars }, countTogether(state)],
  };
}

function reduce(state: TenFrameAddState, action: Action): TenFrameAddState {
  switch (action.t) {
    case 'drop':
      return drop(state, action.pieceId, action.at);
    case 'answer':
      return answer(state, action.value);
    case 'helpDone':
      if (state.phase !== 'helping') return state;
      return {
        ...state,
        phase: 'ask',
        effects: [...state.effects, { t: 'say', line: 'ask', vars: varsOf(state.problem) }],
      };
    case 'effectsConsumed':
      if (state.phase === 'feedback') return { ...state, phase: 'done', effects: [] };
      return state.effects.length === 0 ? state : { ...state, effects: [] };
    default: // tap, submit: 이 활동은 쓰지 않는다
      return state;
  }
}

export const tenFrameAdd: ActivityDef<TenFrameAddState> = {
  type: 'ten-frame-add',
  supportsTap: false,
  init,
  reduce,
  pieces: (s) => s.pieces,
  slots: () => SLOTS,
};
