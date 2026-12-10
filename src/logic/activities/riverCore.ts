// 강 활동 공통 부품(빼기 강, 3권): take-away·ten-frame-take가 createRiverActivity로 만들어지고, break-ten(T38)은 낮은 층 부품을 쓴다.
// 좌표(로직 좌표, 블록 한 칸 = 1.0): 틀 'f'는 (0,0) 원점, 강 칸 rv0…rv{b-1}은 (7 + i % 5, floor(i / 5)).
// 규칙: 낱개만 끌 수 있다(막대는 fixed). 틀 → 강으로 옮길 때만 "남은 수"를 거꾸로 센다(countTick). 되돌리기·틀 사이·강 안 옮기기는 snap만(소리 없음).
// 놓을 곳이 없으면 조각은 원래 칸에 그대로 남는다(slot을 비우지 않는다).
import type { ActivityType, Answer, Problem, SubProblem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, Phase, PieceView, SlotView, Vec2 } from './contract.js';
import { bySlotOrder, consumeEffects, countRodsThenUnits, judge, linesOf, occupiedBy, resumeAsk } from './flow.js';
import { createFrame } from './frame.js';
import { snapTarget } from './snap.js';

export const RIVER_ZONE = 'river';
export const RIVER_PREFIX = 'rv';
export const FRAME_PREFIX = 'f';
export const FRAME_ORIGIN: Vec2 = { x: 0, y: 0 };
export const MAX_TAKE = 9; // 한 번에 덜 수 있는 수(강 칸 두 줄: 5 + 4)
const RIVER_X = 7;
const RIVER_COLS = 5;

export interface RiverState extends BaseState<SubProblem> {
  pieces: PieceView[];
}

/** 강 칸 b개: rv0…rv{b-1}, 중심 (7 + i % 5, floor(i / 5)). */
export const riverSlots = (b: number): SlotView[] =>
  Array.from({ length: b }, (_, i) => ({ id: `${RIVER_PREFIX}${i}`, center: { x: RIVER_X + (i % RIVER_COLS), y: Math.floor(i / RIVER_COLS) }, zone: RIVER_ZONE }));

export const inRiver = (p: PieceView): boolean => p.slot !== null && p.slot.startsWith(RIVER_PREFIX);

/** 강의 조각에 takenAway를 달아 뷰·그림이 옅게 그리게 한다. */
export const withTaken = (pieces: PieceView[]): PieceView[] => pieces.map((p) => (inRiver(p) ? { ...p, takenAway: true } : p));

/** 지금 강 밖에 있는 수(막대 10, 낱개 1): 거꾸로 세는 수. */
export const countdownK = (pieces: PieceView[]): number => pieces.reduce((n, p) => (inRiver(p) ? n : n + (p.kind === 'rod' ? 10 : 1)), 0);

/**
 * 조각을 가까운 빈 칸으로 옮긴다. 대상이 없으면 pieces를 바꾸지 않고(slot 그대로) return 효과를 낸다.
 * placeOnSlots와 달리 실패해도 칸을 비우지 않는다: 강 활동의 낱개는 늘 어느 칸엔가 있다.
 */
export function moveOnSlots(pieces: PieceView[], slots: SlotView[], pieceId: string, at: Vec2): { pieces: PieceView[]; effect: Effect } {
  const target = snapTarget(at, slots, occupiedBy(pieces, pieceId));
  if (target === null) return { pieces, effect: { t: 'return', pieceId } };
  return { pieces: pieces.map((p) => (p.id === pieceId ? { ...p, slot: target } : p)), effect: { t: 'snap', pieceId, slot: target } };
}

/** 문제의 변수. places(3단계)면 차의 자리 tens·ones도 담는다. */
export const riverVars = (p: SubProblem, places = false): Record<string, number> => ({
  a: p.a,
  b: p.b,
  diff: p.diff,
  ...(places ? { tens: Math.floor(p.diff / 10), ones: p.diff % 10 } : {}),
});

/** 강 활동이 받을 수 있는 sub 문제인가(아니면 던진다): 덜 수 b는 1..9, 차는 1 이상. */
export function assertRiverProblem(type: string, problem: Problem): SubProblem {
  if (problem.kind !== 'sub') throw new Error(`${type}: sub 문제가 아니다: ${problem.kind}`);
  const { a, b, diff } = problem;
  if (b < 1 || b > MAX_TAKE || diff < 1) throw new Error(`${type}: 범위(덜 수 1..${MAX_TAKE}, 차 ≥ 1)에 맞지 않는다: ${a}-${b}`);
  if (a - b !== diff) throw new Error(`${type}: 차가 맞지 않는다: ${a}-${b}=${diff}`);
  return problem;
}

const slotCache = new Map<number, SlotView[]>();
/** 틀 + 강 칸. b마다 한 번만 만든다. */
export function slotsOf(b: number): SlotView[] {
  let s = slotCache.get(b);
  if (s === undefined) {
    s = [...createFrame(FRAME_PREFIX, FRAME_ORIGIN), ...riverSlots(b)];
    slotCache.set(b, s);
  }
  return s;
}

export function createRiverActivity(cfg: { type: ActivityType; layout: (problem: SubProblem) => PieceView[] }): ActivityDef<RiverState> {
  const varsOf = (p: SubProblem): Record<string, number> => riverVars(p);

  function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): RiverState {
    const sub = assertRiverProblem(cfg.type, problem);
    const explain = opts.explain ?? false;
    return {
      problem: sub,
      phase: 'manipulate',
      explain,
      helpUsed: false,
      result: null,
      effects: [{ t: 'say', line: explain ? 'explain' : 'intro', vars: varsOf(sub) }],
      pieces: cfg.layout(sub),
    };
  }

  function drop(state: RiverState, pieceId: string, at: Vec2): RiverState {
    const piece = state.pieces.find((p) => p.id === pieceId);
    if (state.phase !== 'manipulate' || piece === undefined || piece.fixed) return state;
    const { b } = state.problem;
    const moved = moveOnSlots(state.pieces, slotsOf(b), pieceId, at);
    if (moved.effect.t === 'return') return { ...state, effects: [...state.effects, moved.effect] };
    const effects: Effect[] = [...state.effects, moved.effect];
    let phase: Phase = state.phase;
    if (!state.explain) {
      const intoRiver = !inRiver(piece) && inRiver(moved.pieces.find((p) => p.id === pieceId) as PieceView);
      if (intoRiver) effects.push({ t: 'say', line: 'countTick', vars: { ...varsOf(state.problem), k: countdownK(moved.pieces) } });
      if (moved.pieces.filter(inRiver).length === b) {
        phase = 'ask';
        effects.push({ t: 'say', line: 'ask', vars: varsOf(state.problem) });
      }
    }
    return { ...state, pieces: moved.pieces, phase, effects };
  }

  function answer(state: RiverState, value: Answer): RiverState {
    const vars = varsOf(state.problem);
    return judge(state, value, {
      right: [{ t: 'showEquation', line: 'equation', vars }],
      help: [{ t: 'say', line: 'help', vars }, countRodsThenUnits(bySlotOrder(state.pieces.filter((p) => !inRiver(p)), slotsOf(state.problem.b)))],
    });
  }

  function reduce(state: RiverState, action: Action): RiverState {
    switch (action.t) {
      case 'drop':
        return drop(state, action.pieceId, action.at);
      case 'answer':
        return answer(state, action.value);
      case 'helpDone':
        return resumeAsk(state, { t: 'say', line: 'ask', vars: varsOf(state.problem) });
      case 'effectsConsumed':
        return consumeEffects(state);
      default: // tap, submit, autoPlace: 이 활동은 쓰지 않는다
        return state;
    }
  }

  function lineVars(problem: Problem, opts: { explain: boolean }): LineVarsEntry[] {
    const sub = assertRiverProblem(cfg.type, problem);
    const v = varsOf(sub);
    if (opts.explain) return linesOf(v, 'explain');
    const ticks = Array.from({ length: sub.b }, (_, i): LineVarsEntry => ({ line: 'countTick', vars: { ...v, k: sub.a - 1 - i } }));
    return [...linesOf(v, 'intro'), ...ticks, ...linesOf(v, 'ask', 'equation', 'help')];
  }

  return {
    type: cfg.type,
    supportsTap: false,
    init,
    reduce,
    lineVars,
    pieces: (s) => withTaken(s.pieces),
    slots: (s) => slotsOf(s.problem.b),
  };
}
