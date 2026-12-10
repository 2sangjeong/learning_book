// 접시 부품(4권): 같은 수씩 묶기·몇의 몇 배(그리고 뛰어 세기·몇씩 몇 묶음)가 함께 쓰는 좌표·놓기·세기.
// 좌표 규약(로직 좌표, 블록 한 칸 = 1.0):
//  - 접시 i(0..4)의 중심은 (i × 4.6, 0). k칸 접시의 칸은 열 min(k, 3) × 줄 ⌈k / 3⌉로 접시 중심에 가운데 맞춰 놓는다
//    (k = 2는 중심 둘레 좌우 두 칸, k = 4는 3칸 + 1칸 줄). 9칸 접시는 3×3. 칸 간격 1.0.
//    칸 id는 `p{i}s{j}`, zone은 `plate:{i}`. k칸 접시는 j = 0..k−1만 쓴다.
//  - 몇의 몇 배의 기준(파란) 접시는 중심 (9.2, −5.6): 접시 줄(접시 0–4) 가로 가운데 위(logic y는 아래로 자라 위쪽은 음수).
//    가장 큰 원판(반지름 2.2)끼리도 세로로 1.2 떨어진다[M8.1 아빠 실기 2026-12-11]. 칸 id `ref{j}`, zone `plate:ref`.
//  - 더미(낱개 공급) i번째 자리는 (i % 7, 4.2 + ⌊i / 7⌋): 접시 줄 아래, 최대 28개(4줄). 첫 줄 블록의 뒤 가장자리(3.7)가 가장 큰 원판(9칸, 앞 가장자리 2.2)보다
//    1.5 앞이라 화면에서 블록 윗면이 원판을 가리지 않는다[T47 검토].
//  - 접시 단위 강조 id 규약은 `plate:{i}`(`plate:ref`). 뷰가 그 접시의 블록 전부와 원판 테두리를 강조한다.
import { readNumber } from '../korean.js';
import { MAX_PRODUCT, type Answer, type GroupsProblem, type Problem } from '../problem.js';
import type { Action, BaseState, Effect, PieceView, PlateView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, placeOnSlots, resumeAsk } from './flow.js';

export interface PlateState extends BaseState<GroupsProblem> {
  pieces: PieceView[];
  /** 몇의 몇 배: "접시를 꽉 채워 볼까?"를 이미 말했는가(문제당 한 번) */
  warned: boolean;
}

export const PLATE_PITCH = 4.6;
export const MAX_PLATES = 5;
export const REF_CENTER: Vec2 = { x: 9.2, y: -5.6 };
export const PLATE_ZONE_REF = 'plate:ref';
const PILE_COLS = 7;
const PILE_Y0 = 4.2;
const DISC_MARGIN = 0.7;
const CELL_COLS = 3;

/** 묶음 세기 낱말: 접시를 하나씩 강조하며 "한 묶음, 두 묶음…" 센다. 최대 접시 5개. */
export const GROUP_WORDS: readonly string[] = ['한 묶음', '두 묶음', '세 묶음', '네 묶음', '다섯 묶음'];

export const plateCenter = (i: number): Vec2 => ({ x: i * PLATE_PITCH, y: 0 });
export const pileHome = (i: number): Vec2 => ({ x: i % PILE_COLS, y: PILE_Y0 + Math.floor(i / PILE_COLS) });
export const plateZone = (i: number): string => `plate:${i}`;
/** 칸이 cells개인 접시에서 칸 j의 접시 중심 기준 자리: 열 min(cells, 3) × 줄 ⌈cells / 3⌉, 줄마다 가운데 맞춤. */
function cellOffset(j: number, cells: number): Vec2 {
  const rows = Math.ceil(cells / CELL_COLS);
  const row = Math.floor(j / CELL_COLS);
  const inRow = row === rows - 1 ? cells - CELL_COLS * row : CELL_COLS; // 마지막 줄은 남은 칸만
  return { x: (j % CELL_COLS) - (inRow - 1) / 2, y: row - (rows - 1) / 2 };
}

function cellsAround(center: Vec2, cells: number, id: (j: number) => string, zone: string): SlotView[] {
  return Array.from({ length: cells }, (_, j) => {
    const o = cellOffset(j, cells);
    return { id: id(j), center: { x: center.x + o.x, y: center.y + o.y }, zone };
  });
}
/** 접시 i의 칸 cells개(k칸 접시는 k, 몇씩 몇 묶음의 접시는 9). */
export const plateSlots = (i: number, cells: number): SlotView[] => cellsAround(plateCenter(i), cells, (j) => `p${i}s${j}`, plateZone(i));
export const refSlots = (cells: number): SlotView[] => cellsAround(REF_CENTER, cells, (j) => `ref${j}`, PLATE_ZONE_REF);

const PLATE_SLOT = /^p(\d+)s\d+$/;
/** 칸 id가 속한 접시 번호. 기준 접시·접시가 아닌 칸·null이면 null. */
export function plateOf(slotId: string | null): number | null {
  const m = slotId === null ? null : PLATE_SLOT.exec(slotId);
  return m === null ? null : Number(m[1]);
}

/** 원판: 반지름은 쓰는 칸 가장자리가 가장 먼 곳(중심에서 칸 반 개 바깥) + 0.7. 칸 수 k에 따라 다르다. */
export function plateView(id: string, center: Vec2, cells: number, tone: PlateView['tone'], showSlots: boolean): PlateView {
  const far = Math.max(0, ...Array.from({ length: cells }, (_, j) => Math.max(Math.abs(cellOffset(j, cells).x), Math.abs(cellOffset(j, cells).y)) + 0.5));
  return { id, center, radius: far + DISC_MARGIN, tone, showSlots };
}

/** 접시 번호별 블록 수(블록이 든 접시만) */
function countsByPlate(pieces: PieceView[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const p of pieces) {
    const i = plateOf(p.slot);
    if (i !== null) counts.set(i, (counts.get(i) ?? 0) + 1);
  }
  return counts;
}
/** 블록이 든 접시의 블록 수 목록(접시 번호순) */
export const plateCounts = (pieces: PieceView[]): number[] => [...countsByPlate(pieces).entries()].sort(([a], [b]) => a - b).map(([, c]) => c);
/** 블록이 정확히 k개 든 접시 번호(오름차순) */
export const fullPlates = (pieces: PieceView[], k: number): number[] =>
  [...countsByPlate(pieces).entries()].filter(([, c]) => c === k).map(([i]) => i).sort((a, b) => a - b);
/** 블록이 1..k−1개 든 덜 찬 접시가 있는가 */
export const hasPartialPlate = (pieces: PieceView[], k: number): boolean => [...countsByPlate(pieces).values()].some((c) => c < k);

/** 찬 접시의 블록을 고정한다(묶음으로 굳는다). 바뀐 것이 없으면 같은 배열. */
export function lockFullPlates(pieces: PieceView[], k: number): PieceView[] {
  const full = new Set(fullPlates(pieces, k));
  if (!pieces.some((p) => !p.fixed && full.has(plateOf(p.slot) ?? -1))) return pieces;
  return pieces.map((p) => (!p.fixed && full.has(plateOf(p.slot) ?? -1) ? { ...p, fixed: true } : p));
}

/**
 * 낱개를 놓는다: 빈 칸 가까이면 붙고(snap), 칸 밖이면 칸을 비우고 더미 제자리로 돌려보낸다(return).
 * 고정 조각·없는 조각은 null(아무 일도 없다).
 */
export function dropOnPlates(pieces: PieceView[], slots: SlotView[], pieceId: string, at: Vec2): { pieces: PieceView[]; effect: Effect } | null {
  const piece = pieces.find((p) => p.id === pieceId);
  if (piece === undefined || piece.fixed) return null;
  return placeOnSlots(pieces, slots, pieceId, at);
}

export const groupsVars = (p: GroupsProblem): Record<string, number> => ({ n: p.n, k: p.k, m: p.m });

/** 접시 활동이 받는 문제: groups, k 2..maxK(기본 5; 뛰어 세기는 10), m 2..5, n = k·m(≤ 30). */
export function assertPlateProblem(name: string, problem: Problem, maxK = MAX_PLATES): asserts problem is GroupsProblem {
  if (problem.kind !== 'groups') throw new Error(`${name}: groups 문제가 아니다: ${problem.kind}`);
  const inRange = (x: number, max: number): boolean => Number.isInteger(x) && x >= 2 && x <= max;
  const ok = inRange(problem.k, maxK) && inRange(problem.m, MAX_PLATES) && problem.n === problem.k * problem.m && problem.n <= MAX_PRODUCT;
  if (!ok) throw new Error(`${name}: k는 2..${maxK}, m은 2..5, n = k·m ≤ ${MAX_PRODUCT}여야 한다(범위): ${problem.k}×${problem.m}=${problem.n}`);
}

/** 더미 낱개 n개(id u0..): 칸에 없으면 더미 제자리(pileHome)에 있다. */
export const pileUnits = (n: number, added: boolean): PieceView[] =>
  Array.from({ length: n }, (_, i) => ({ id: `u${i}`, kind: 'unit' as const, slot: null, home: pileHome(i), fixed: false, ...(added ? { added: true as const } : {}) }));
export const pileEmpty = (pieces: PieceView[]): boolean => pieces.every((p) => p.slot !== null);

/** 낱개 놓기의 공통 부분: 놓은 결과(찬 접시는 고정)와 효과. 아무 일도 없으면 null. */
export function placeFlow(state: PlateState, pieceId: string, at: Vec2, slots: SlotView[]): { pieces: PieceView[]; effects: Effect[]; snapped: boolean } | null {
  if (state.phase !== 'manipulate') return null;
  const placed = dropOnPlates(state.pieces, slots, pieceId, at);
  if (placed === null) return null;
  const snapped = placed.effect.t === 'snap';
  return { pieces: snapped ? lockFullPlates(placed.pieces, state.problem.k) : placed.pieces, effects: [...state.effects, placed.effect], snapped };
}

/** 접시 번호를 세는 말: 접시 i(번호순) 하나씩 강조하며 센다. 낱말 하나가 접시 하나이므로 접시 사이마다 문장 쉼을 둔다(groupStarts 1..n−1). */
export function countPlates(plates: number[], words: readonly string[]): Extract<Effect, { t: 'countTogether' }> {
  return { t: 'countTogether', spoken: words.slice(0, plates.length), highlight: plates.map(plateZone), groupStarts: plates.slice(1).map((_, i) => i + 1) };
}
export const nativeWords = (count: number): string[] => Array.from({ length: count }, (_, i) => readNumber(i + 1, 'native'));

/** 접시 활동(make-groups·times-of)의 공통 reduce: 놓기와 도움 뒤 다시 묻기는 활동이 준다. */
export function plateReduce(
  state: PlateState,
  action: Action,
  parts: { drop(s: PlateState, pieceId: string, at: Vec2): PlateState; answer(s: PlateState, v: Answer): PlateState; ask: Effect },
): PlateState {
  switch (action.t) {
    case 'drop':
      return parts.drop(state, action.pieceId, action.at);
    case 'answer':
      return parts.answer(state, action.value);
    case 'helpDone':
      return resumeAsk(state, parts.ask);
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // tap, submit, autoPlace: 이 활동은 쓰지 않는다
      return state;
  }
}

