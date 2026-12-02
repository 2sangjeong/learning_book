import type { Vec2 } from '../../logic/activities/contract.js';

export interface DragTracker {
  down(pointerId: number, at: Vec2): void;
  move(pointerId: number, at: Vec2): void;
  /** 잡고 있던 포인터가 놓였을 때만 { pieceId, at }. 다른 포인터면 null. */
  up(pointerId: number, at: Vec2): { pieceId: string; at: Vec2 } | null;
  /** pointercancel: 잡고 있던 포인터면 pieceId(제자리로 돌려보낸다), 아니면 null. */
  cancel(pointerId: number): string | null;
  active(): string | null;
  /** 잡고 있는 포인터의 마지막 위치 */
  position(): Vec2 | null;
}

/** 첫 포인터 하나만 조각을 잡는다. 이미 잡고 있으면 다른 포인터의 down·move·up·cancel은 무시한다. */
export function createDragTracker(pick: (at: Vec2) => string | null): DragTracker {
  let owner: number | null = null;
  let piece: string | null = null;
  let pos: Vec2 | null = null;
  const end = (): void => {
    owner = null;
    piece = null;
    pos = null;
  };
  return {
    down(pointerId, at): void {
      if (owner !== null) return;
      const id = pick(at);
      if (id === null) return;
      owner = pointerId;
      piece = id;
      pos = { ...at };
    },
    move(pointerId, at): void {
      if (pointerId === owner) pos = { ...at };
    },
    up(pointerId, at) {
      if (pointerId !== owner || piece === null) return null;
      const res = { pieceId: piece, at: { ...at } };
      end();
      return res;
    },
    cancel(pointerId) {
      if (pointerId !== owner) return null;
      const id = piece;
      end();
      return id;
    },
    active: () => piece,
    position: () => (pos === null ? null : { ...pos }),
  };
}
