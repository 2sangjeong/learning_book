import { PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import { grabRadius } from '../../src/client/view3d/views/tenFrameAdd.js';
import { effectiveDpr, frameCamera, toLogicPoint, toNdcPoint, type Bounds } from '../../src/client/view3d/stage.js';

test('effectiveDpr(2.6, 2) === 2, effectiveDpr(1, 2) === 1', () => {
  expect(effectiveDpr(2.6, 2)).toBe(2);
  expect(effectiveDpr(1, 2)).toBe(1);
  expect(effectiveDpr(0, 2)).toBe(1); // 잘못된 값은 1로
});

const BOUNDS: Bounds = { minX: -2.5, maxX: 15.5, minY: -4.5, maxY: 5.5 };

const cornersNdc = (cam: PerspectiveCamera, b: Bounds) => {
  const out: Array<{ x: number; y: number }> = [];
  for (const x of [b.minX, b.maxX]) for (const y of [b.minY, b.maxY]) out.push(toNdcPoint(cam, { x, y }));
  return out;
};

test.each([0.5, 0.75, 1.0, 1.4, 2.0])('카메라 맞춤: 가로세로비 %f에서도 활동 범위가 화면 안에 들어가고 꽉 찬다', (aspect) => {
  const cam = new PerspectiveCamera(40, aspect, 0.1, 200);
  frameCamera(cam, BOUNDS);
  const pts = cornersNdc(cam, BOUNDS);
  const m = Math.max(...pts.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]));
  expect(m).toBeLessThanOrEqual(1);
  expect(m).toBeGreaterThan(0.85); // 조각을 되도록 크게
});

test('좌표 변환: 화면 좌표(NDC) → 로직 → 화면 좌표가 되돌아온다, 로직 한 칸은 양의 크기', () => {
  const cam = new PerspectiveCamera(40, 1.3, 0.1, 200);
  frameCamera(cam, BOUNDS);
  for (const p of [{ x: 0, y: 0 }, { x: 4, y: 1 }, { x: 10.5, y: 0.5 }, { x: -2, y: 0.5 }]) {
    const n = toNdcPoint(cam, p);
    const back = toLogicPoint(cam, n.x, n.y);
    expect(back.x).toBeCloseTo(p.x, 6);
    expect(back.y).toBeCloseTo(p.y, 6);
  }
  // 화면 위쪽(안쪽)이 로직 y가 작은 쪽이다
  expect(toNdcPoint(cam, { x: 0, y: 0 }).y).toBeGreaterThan(toNdcPoint(cam, { x: 0, y: 1 }).y);
});

test('잡는 반경: 0.75칸과 44px 중 큰 쪽(작은 화면일수록 칸 수가 커진다)', () => {
  expect(grabRadius(100)).toBe(0.75); // 칸이 100px면 44px는 0.44칸이므로 0.75칸
  expect(grabRadius(40)).toBeCloseTo(1.1, 9); // 칸이 40px면 44px = 1.1칸
  expect(grabRadius(0)).toBe(0.75); // 크기를 모르면 0.75칸
});
