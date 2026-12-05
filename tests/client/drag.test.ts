import { expect, test } from 'vitest';
import { createDragTracker } from '../../src/client/view3d/drag.js';

// 조각 'a'는 (1,1), 'b'는 (5,1)에 있다. 잡는 반경은 0.75.
const PIECES: Record<string, { x: number; y: number }> = { a: { x: 1, y: 1 }, b: { x: 5, y: 1 } };
const R = 0.75;
const pick = (at: { x: number; y: number }): string | null => {
  let best: string | null = null;
  let bestD = Infinity;
  for (const [id, p] of Object.entries(PIECES)) {
    const d = Math.hypot(at.x - p.x, at.y - p.y);
    if (d <= R && d < bestD) {
      best = id;
      bestD = d;
    }
  }
  return best;
};

test('드래그: 첫 포인터만 잡고, 두 번째 포인터의 move/up은 무시', () => {
  const t = createDragTracker(pick);
  t.down(1, { x: 1, y: 1 });
  expect(t.active()).toBe('a');
  t.down(2, { x: 5, y: 1 }); // 두 번째 손가락: 새로 잡지 못한다
  expect(t.active()).toBe('a');
  t.move(2, { x: 9, y: 9 });
  expect(t.position()).toEqual({ x: 1, y: 1 });
  expect(t.up(2, { x: 9, y: 9 })).toBeNull();
  expect(t.active()).toBe('a'); // 두 번째 포인터의 up은 끌기를 끝내지 않는다
  expect(t.cancel(2)).toBeNull();
  t.move(1, { x: 2, y: 1 });
  expect(t.position()).toEqual({ x: 2, y: 1 });
  expect(t.up(1, { x: 3, y: 1 })).toEqual({ pieceId: 'a', at: { x: 3, y: 1 } });
  expect(t.active()).toBeNull();
  expect(t.position()).toBeNull();
});

test('드래그: pointercancel이면 잡던 pieceId를 돌려주고(제자리 복귀) active null', () => {
  const t = createDragTracker(pick);
  t.down(7, { x: 5.2, y: 1 });
  expect(t.active()).toBe('b');
  expect(t.cancel(7)).toBe('b');
  expect(t.active()).toBeNull();
  expect(t.up(7, { x: 5, y: 1 })).toBeNull(); // 이미 끝난 포인터
  expect(t.cancel(7)).toBeNull();
});

test('드래그: 잡는 반경 0.75 안이면 pick, 밖이면 null', () => {
  const inside = createDragTracker(pick);
  inside.down(1, { x: 1.75, y: 1 }); // 거리 0.75: 경계 안
  expect(inside.active()).toBe('a');
  const outside = createDragTracker(pick);
  outside.down(1, { x: 1.76, y: 1 });
  expect(outside.active()).toBeNull();
  expect(outside.up(1, { x: 1.76, y: 1 })).toBeNull();
  // 아무것도 못 잡았을 때 같은 포인터의 다음 down은 다시 시도할 수 있다
  outside.down(1, { x: 5, y: 1 });
  expect(outside.active()).toBe('b');
});

test('드래그: 잡지 못한 손가락이 있어도 다른 손가락이 먼저 잡을 수 있다', () => {
  const t = createDragTracker(pick);
  t.down(1, { x: 3, y: 3 }); // 빈 곳
  expect(t.active()).toBeNull();
  t.down(2, { x: 5, y: 1 });
  expect(t.active()).toBe('b');
  t.move(1, { x: 0, y: 0 });
  expect(t.position()).toEqual({ x: 5, y: 1 });
});
