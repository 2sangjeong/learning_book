// 활동 reducer가 함께 쓰는 흐름 부품: 칸 점유, 효과 소비, 답 판정과 도움, 도움 뒤 다시 묻기.
import { readNumber } from '../korean.js';
import type { Answer, Problem } from '../problem.js';
import { judgeAnswer } from '../problem.js';
import type { BaseState, Effect, LineVarsEntry, PieceView, SlotView, Vec2 } from './contract.js';
import { snapTarget } from './snap.js';

/** lineVars 부품: 같은 vars로 낼 줄 이름들을 (line, vars) 목록으로 만든다. */
export function linesOf(vars: Record<string, number>, ...lines: string[]): LineVarsEntry[] {
  return lines.map((line) => ({ line, vars }));
}

export function occupiedBy(pieces: PieceView[], except?: string): Set<string> {
  const s = new Set<string>();
  for (const p of pieces) if (p.slot !== null && p.id !== except) s.add(p.slot);
  return s;
}

/** 낱개를 놓는다: 가까운 빈 칸이면 그 칸에 들어가고(snap), 아니면 칸을 비우고 제자리로 돌려보낸다(return). */
export function placeOnSlots(pieces: PieceView[], slots: SlotView[], pieceId: string, at: Vec2): { pieces: PieceView[]; effect: Effect } {
  const target = snapTarget(at, slots, occupiedBy(pieces, pieceId));
  const placed = pieces.map((p) => (p.id === pieceId ? { ...p, slot: target } : p));
  return { pieces: placed, effect: target === null ? { t: 'return', pieceId } : { t: 'snap', pieceId, slot: target } };
}

/** 칸 순서(slots 목록의 앞에서부터)대로 늘어놓는다. 칸이 없는 조각(막대)은 맨 앞. 같은 칸 순위는 원래 순서를 지킨다. */
export function bySlotOrder(pieces: PieceView[], slots: SlotView[]): PieceView[] {
  const rank = (p: PieceView): number => slots.findIndex((s) => s.id === p.slot);
  return [...pieces].sort((x, y) => rank(x) - rank(y));
}

/** 같이 세기: 막대는 열, 스물…, 이어서 낱개를 누적 고유어(열하나, 열둘…)로 센다. start개를 이미 센 데서 이어 세면 그 수만큼 더한 수로 센다. */
export function countRodsThenUnits(pieces: PieceView[], start = 0): Extract<Effect, { t: 'countTogether' }> {
  const rods = pieces.filter((p) => p.kind === 'rod');
  const units = pieces.filter((p) => p.kind === 'unit');
  return {
    t: 'countTogether',
    spoken: [
      ...rods.map((_, i) => readNumber(start + (i + 1) * 10, 'native')),
      ...units.map((_, j) => readNumber(start + rods.length * 10 + j + 1, 'native')),
    ],
    highlight: [...rods.map((r) => r.id), ...units.map((u) => u.id)],
  };
}

/** 두 그림을 차례로 센다: 앞 그림을 센 뒤 뒤 그림을 이어 센다(carry)거나 하나부터 다시 센다. */
export function countTwoGroups(first: PieceView[], second: PieceView[], carry: boolean): Extract<Effect, { t: 'countTogether' }> {
  const a = countRodsThenUnits(first);
  const total = first.reduce((n, p) => n + (p.kind === 'rod' ? 10 : 1), 0);
  const b = countRodsThenUnits(second, carry ? total : 0);
  return { t: 'countTogether', spoken: [...a.spoken, ...b.spoken], highlight: [...a.highlight, ...b.highlight] };
}

/** effectsConsumed: feedback이면 done으로, 아니면 쌓인 효과를 비운다. 비울 것이 없으면 같은 state 객체. */
export function consumeEffects<S extends BaseState>(state: S): S {
  if (state.phase === 'feedback') return { ...state, phase: 'done', effects: [] };
  return state.effects.length === 0 ? state : { ...state, effects: [] };
}

/** ask에서만 판정한다. 맞으면 feedback(+right 효과), 틀리면 helping(+help 효과, helpUsed). */
export function judge<S extends BaseState<Problem>>(state: S, value: Answer, flow: { right: Effect[]; help: Effect[] }): S {
  if (state.phase !== 'ask') return state;
  if (judgeAnswer(state.problem, value)) {
    return {
      ...state,
      phase: 'feedback',
      result: { correct: true, clean: !state.helpUsed },
      effects: [...state.effects, ...flow.right],
    };
  }
  return { ...state, phase: 'helping', helpUsed: true, effects: [...state.effects, ...flow.help] };
}

/** 막대·낱개로 합을 묻는 활동의 답 처리: 맞으면 식 보여 주기, 틀리면 도움 말과 막대부터 같이 세기. */
export function judgeByCounting<S extends BaseState<Problem> & { pieces: PieceView[] }>(state: S, value: Answer, vars: Record<string, number>): S {
  return judge(state, value, {
    right: [{ t: 'showEquation', line: 'equation', vars }],
    help: [{ t: 'say', line: 'help', vars }, countRodsThenUnits(state.pieces)],
  });
}

/** helpDone: 같이 세기가 끝나면 다시 ask로 돌아가 묻는다. */
export function resumeAsk<S extends BaseState>(state: S, ask: Effect): S {
  if (state.phase !== 'helping') return state;
  return { ...state, phase: 'ask', effects: [...state.effects, ask] };
}
