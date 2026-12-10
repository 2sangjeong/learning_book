// break-ten (math.b3.s3, 핵심): 막대 ⌊a/10⌋개 + 첫 틀 f에 낱개 a mod 10개, 둘째 틀 g는 비어 있다. 낱개가 모자라면 막대를 눌러 낱개 10개로 풀고(unbundle),
// b개를 강으로 덜어 내며 거꾸로 센 뒤(강 활동 공통 규칙은 riverCore), 남은 것이 막대 몇 개·낱개 몇 개인지 묻는다. 이 단계는 늘 받아내림이 있다(a mod 10 < b).
// 좌표(로직 좌표): 틀 f (0,0), 틀 g (0,2.5), 강 칸 rv0…rv{b-1}. 풀린 낱개 u0…u9는 빈 칸에 g0…g9, 이어서 f0…f9 순서로 들어간다.
import { borrows, type Answer, type Problem, type SubProblem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, Phase, PieceView, SlotView, Vec2 } from './contract.js';
import { bySlotOrder, consumeEffects, countRodsThenUnits, judge, linesOf, occupiedBy, resumeAsk } from './flow.js';
import { createFrame, FRAME_SIZE, rodHome } from './frame.js';
import { assertRiverProblem, countdownK, FRAME_ORIGIN, FRAME_PREFIX, inRiver, moveOnSlots, riverSlots, riverVars, withTaken } from './riverCore.js';

export const SECOND_FRAME_PREFIX = 'g';
export const SECOND_FRAME_ORIGIN: Vec2 = { x: 0, y: 2.5 };
const MIN_A = 11;
const MAX_A = 30;
const ROD_UNIT_FROM_DY = -4.5; // 풀린 낱개 i의 출발 자리: 막대 자리의 줄 (rod.x, rod.y − 4.5 + i)

export interface BreakTenState extends BaseState<SubProblem> {
  pieces: PieceView[];
  /** 막대를 이미 풀었는가(문제당 한 번). */
  unbundled: boolean;
  /** "낱개가 모자라네!"를 이미 말했는가(문제당 한 번). */
  needSaid: boolean;
}

const F_SLOTS = createFrame(FRAME_PREFIX, FRAME_ORIGIN);
const G_SLOTS = createFrame(SECOND_FRAME_PREFIX, SECOND_FRAME_ORIGIN);
/** 풀린 낱개가 들어가는 순서: g0…g9, 이어서 f0…f9. */
const UNBUNDLE_ORDER: SlotView[] = [...G_SLOTS, ...F_SLOTS];
/** 모으기 순서: f0…f9, 이어서 g0…g9. */
const COLLECT_ORDER: SlotView[] = [...F_SLOTS, ...G_SLOTS];

const slotCache = new Map<number, SlotView[]>();
/** 두 틀 + 강 칸. b마다 한 번만 만든다. */
export function breakTenSlots(b: number): SlotView[] {
  let s = slotCache.get(b);
  if (s === undefined) {
    s = [...F_SLOTS, ...G_SLOTS, ...riverSlots(b)];
    slotCache.set(b, s);
  }
  return s;
}

const varsOf = (p: SubProblem): Record<string, number> => riverVars(p, true);
const outsideUnits = (pieces: PieceView[]): PieceView[] => pieces.filter((p) => p.kind === 'unit' && !inRiver(p));
const rodIds = (pieces: PieceView[]): string[] => pieces.filter((p) => p.kind === 'rod').map((p) => p.id);

/** 막대가 모자랄 때 알린다: 말 + 막대 강조(소리는 말뿐). */
const needEffects = (s: SubProblem, pieces: PieceView[]): Effect[] => [
  { t: 'say', line: 'needUnbundle', vars: varsOf(s) },
  { t: 'highlight', ids: rodIds(pieces) },
];

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): BreakTenState {
  const sub = assertRiverProblem('break-ten', problem);
  const { a, b } = sub;
  if (a < MIN_A || a > MAX_A || !borrows(a, b)) throw new Error(`break-ten: 범위(${MIN_A} ≤ a ≤ ${MAX_A}, 받아내림 있음)에 맞지 않는다: ${a}-${b}`);
  if (sub.tensChoices === undefined || sub.onesChoices === undefined) throw new Error('break-ten: 자리별 선택지(tensChoices·onesChoices)가 없다');
  const explain = opts.explain ?? false;
  const rods: PieceView[] = Array.from({ length: Math.floor(a / 10) }, (_, i) => ({ id: `r${i}`, kind: 'rod', slot: null, home: rodHome(i), fixed: true }));
  const units: PieceView[] = F_SLOTS.slice(0, a % 10).map((s, i) => ({ id: `a${i}`, kind: 'unit', slot: s.id, home: { ...s.center }, fixed: false }));
  const needNow = !explain && units.length === 0; // 20, 30: 처음부터 낱개가 없다
  const effects: Effect[] = [{ t: 'say', line: explain ? 'explain' : 'intro', vars: varsOf(sub) }, ...(needNow ? needEffects(sub, rods) : [])];
  return { problem: sub, phase: 'manipulate', explain, helpUsed: false, result: null, effects, pieces: [...rods, ...units], unbundled: false, needSaid: needNow };
}

/** 풀 수 있는 때(§2.4): 막대, 아직 안 풀었고, 덜어 낼 것이 두 틀의 낱개보다 많다. */
const canUnbundle = (state: BreakTenState, piece: PieceView | undefined): piece is PieceView =>
  state.phase === 'manipulate' &&
  piece !== undefined &&
  piece.kind === 'rod' &&
  !state.unbundled &&
  state.problem.b - state.pieces.filter(inRiver).length > outsideUnits(state.pieces).length;

/** 막대를 누르면 막대가 사라지고 낱개 u0…u9가 빈 칸에 생긴다(막대 자리에서 칸으로 움직인다). 소리는 없다. */
function tap(state: BreakTenState, pieceId: string): BreakTenState {
  const rod = state.pieces.find((p) => p.id === pieceId);
  if (!canUnbundle(state, rod)) return state;
  const taken = occupiedBy(state.pieces);
  const free = UNBUNDLE_ORDER.filter((s) => !taken.has(s.id));
  if (free.length < FRAME_SIZE) return state; // 두 틀에는 늘 자리가 있다(낱개 ≤ 9). 없으면 건드리지 않는다
  const born: PieceView[] = free.slice(0, FRAME_SIZE).map((s, i) => ({
    id: `u${i}`,
    kind: 'unit',
    slot: s.id,
    home: { ...s.center },
    fixed: false,
    from: { x: rod.home.x, y: rod.home.y + ROD_UNIT_FROM_DY + i },
  }));
  return {
    ...state,
    pieces: [...state.pieces.filter((p) => p.id !== pieceId), ...born],
    unbundled: true,
    effects: [...state.effects, { t: 'unbundle', rodId: pieceId, pieceIds: born.map((p) => p.id) }],
  };
}

/** 강 밖 낱개를 f0부터 칸 순서(f 다음 g)로 다시 놓는다. 자리가 바뀌는 낱개만, 새 칸 순서대로 snap을 낸다. */
function collect(pieces: PieceView[]): { pieces: PieceView[]; effects: Effect[] } {
  const rank = (p: PieceView): number => COLLECT_ORDER.findIndex((s) => s.id === p.slot);
  const sorted = outsideUnits(pieces).sort((p, q) => rank(p) - rank(q));
  const to = new Map(sorted.map((p, i) => [p.id, (COLLECT_ORDER[i] as SlotView).id]));
  const effects = sorted.flatMap((p): Effect[] => (to.get(p.id) === p.slot ? [] : [{ t: 'snap', pieceId: p.id, slot: to.get(p.id) as string }]));
  return { pieces: pieces.map((p) => (to.has(p.id) ? { ...p, slot: to.get(p.id) as string } : p)), effects };
}

function drop(state: BreakTenState, pieceId: string, at: Vec2): BreakTenState {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (state.phase !== 'manipulate' || piece === undefined || piece.fixed) return state;
  const { problem } = state;
  const moved = moveOnSlots(state.pieces, breakTenSlots(problem.b), pieceId, at);
  if (moved.effect.t === 'return') return { ...state, effects: [...state.effects, moved.effect] };
  let pieces = moved.pieces;
  const effects: Effect[] = [...state.effects, moved.effect];
  const intoRiver = !inRiver(piece) && inRiver(pieces.find((p) => p.id === pieceId) as PieceView);
  let phase: Phase = state.phase;
  let needSaid = state.needSaid;
  if (intoRiver && !state.explain) effects.push({ t: 'say', line: 'countTick', vars: { ...varsOf(problem), k: countdownK(pieces) } });
  const inRiverNow = pieces.filter(inRiver).length;
  if (intoRiver && inRiverNow === problem.b) {
    const c = collect(pieces);
    pieces = c.pieces;
    effects.push(...c.effects);
    if (!state.explain) {
      phase = 'ask';
      effects.push({ t: 'say', line: 'askParts', vars: varsOf(problem) });
    }
  } else if (intoRiver && !state.explain && !needSaid && !state.unbundled && outsideUnits(pieces).length === 0) {
    needSaid = true;
    effects.push(...needEffects(problem, pieces));
  }
  return { ...state, pieces, phase, needSaid, effects };
}

function answer(state: BreakTenState, value: Answer): BreakTenState {
  const vars = varsOf(state.problem);
  return judge(state, value, {
    right: [{ t: 'showEquation', line: 'equation', vars }],
    help: [{ t: 'say', line: 'help', vars }, countRodsThenUnits(bySlotOrder(state.pieces.filter((p) => !inRiver(p)), breakTenSlots(state.problem.b)))],
  });
}

function reduce(state: BreakTenState, action: Action): BreakTenState {
  switch (action.t) {
    case 'drop':
      return drop(state, action.pieceId, action.at);
    case 'tap':
      return tap(state, action.pieceId);
    case 'answer':
      return answer(state, action.value);
    case 'helpDone':
      return resumeAsk(state, { t: 'say', line: 'askParts', vars: varsOf(state.problem) });
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // submit, autoPlace: 이 활동은 쓰지 않는다
      return state;
  }
}

function lineVars(problem: Problem, opts: { explain: boolean }): LineVarsEntry[] {
  const sub = assertRiverProblem('break-ten', problem);
  const v = varsOf(sub);
  if (opts.explain) return linesOf(v, 'explain');
  const ticks = Array.from({ length: sub.b }, (_, i): LineVarsEntry => ({ line: 'countTick', vars: { ...v, k: sub.a - 1 - i } }));
  return [...linesOf(v, 'intro'), ...ticks, ...linesOf(v, 'needUnbundle', 'askParts', 'equation', 'help')];
}

export const breakTen: ActivityDef<BreakTenState> = {
  type: 'break-ten',
  supportsTap: false,
  init,
  reduce,
  lineVars,
  pieces: (s) => withTaken(s.pieces),
  slots: (s) => breakTenSlots(s.problem.b),
};
