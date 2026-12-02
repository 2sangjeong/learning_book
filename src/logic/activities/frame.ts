// 10칸 틀 공통 부품. T13(ten-frame-fill)·T14(bundle-ten)·T17(cross-ten)이 재사용한다.
// 좌표 규약(로직 좌표, 블록 한 칸 = 1.0):
//  - 틀은 2줄 × 5칸, 칸 간격 1.0. 칸 i는 줄 floor(i/5), 열 i%5, 중심 = origin + (열, 줄).
//    칸 id는 `${prefix}${i}` (i = 0..9). 줄 0이 먼저 찬다.
//  - 틀 원점은 활동이 정한다(ten-frame-add는 (0,0), 따라서 틀은 x 0..4, y 0..1).
//  - 낱개의 홈은 틀 오른쪽(x ≥ 6.5)에 한 줄로, 막대의 홈은 틀 왼쪽(x = -2)에 둔다.
import type { Effect, PieceView, SlotView, Vec2 } from './contract.js';

export const FRAME_COLS = 5;
export const FRAME_ROWS = 2;
export const FRAME_SIZE = FRAME_COLS * FRAME_ROWS;
export const FRAME_ZONE = 'frame';

/** cols를 FRAME_SIZE로 하면 한 줄 10칸이 된다(count-objects). 기본은 2줄 × 5칸. */
export function createFrame(prefix: string, origin: Vec2, cols = FRAME_COLS): SlotView[] {
  return Array.from({ length: FRAME_SIZE }, (_, i) => ({
    id: `${prefix}${i}`,
    center: { x: origin.x + (i % cols), y: origin.y + Math.floor(i / cols) },
    zone: FRAME_ZONE,
  }));
}

/** 처음부터 칸 0..count-1에 채워져 있는(fixed) 낱개들. id는 `${idPrefix}${i}`. */
export function fixedUnits(idPrefix: string, slots: SlotView[], count: number): PieceView[] {
  return slots.slice(0, count).map((s, i) => ({ id: `${idPrefix}${i}`, kind: 'unit', slot: s.id, home: { ...s.center }, fixed: true }));
}

/** 가득 찬 틀의 낱개들을 막대 하나(id `r${rodIndex}`, 홈 rodHome)로 바꾼다. 묶인 낱개 id는 칸 순서대로 effect에 담는다. */
export function bundleFrame(
  pieces: PieceView[],
  slots: SlotView[],
  rodIndex: number,
  rodHome: Vec2,
): { pieces: PieceView[]; effect: Extract<Effect, { t: 'bundle' }> } {
  const slotIndex = (id: string | null): number => slots.findIndex((s) => s.id === id);
  const inFrame = pieces.filter((p) => p.slot !== null).sort((p, q) => slotIndex(p.slot) - slotIndex(q.slot));
  const ids = new Set(inFrame.map((p) => p.id));
  const rodId = `r${rodIndex}`;
  return {
    pieces: [...pieces.filter((p) => !ids.has(p.id)), { id: rodId, kind: 'rod', slot: null, home: { ...rodHome }, fixed: true }],
    effect: { t: 'bundle', pieceIds: inFrame.map((p) => p.id), rodId },
  };
}

export function isFull(slots: SlotView[], occupied: ReadonlySet<string>): boolean {
  return slots.length > 0 && slots.every((s) => occupied.has(s.id));
}
