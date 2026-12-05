import { expect, test } from 'vitest';
import { tween } from '../../src/client/view3d/tween.js';

/** 프레임마다 dt를 더해 경과 시간을 만든다(무대가 하는 방식). */
const elapsedAfter = (frames: number, dtMs: number): number => {
  let t = 0;
  for (let i = 0; i < frames; i++) t += dtMs;
  return t;
};

test('tween: 같은 경과 시간이면 60Hz·120Hz로 나눠 진행해도 같은 위치', () => {
  const f = tween({ x: 0, y: 0 }, { x: 10, y: -4 }, 250);
  const at60 = f(elapsedAfter(9, 1000 / 60)); // 150ms
  const at120 = f(elapsedAfter(18, 1000 / 120)); // 150ms
  expect(at60.x).toBeCloseTo(at120.x, 9);
  expect(at60.y).toBeCloseTo(at120.y, 9);
  expect(at60.x).toBeGreaterThan(0);
  expect(at60.x).toBeLessThan(10);
});

test('tween: 시작과 끝은 정확하고, 끝난 뒤나 시작 전은 범위 안에 머문다', () => {
  const f = tween({ x: 1, y: 2 }, { x: 5, y: 6 }, 400);
  expect(f(0)).toEqual({ x: 1, y: 2 });
  expect(f(400)).toEqual({ x: 5, y: 6 });
  expect(f(9999)).toEqual({ x: 5, y: 6 });
  expect(f(-50)).toEqual({ x: 1, y: 2 });
});

test('tween: ease-out이라 절반 시간에 절반보다 더 간다, 거꾸로 가지 않는다', () => {
  const f = tween({ x: 0, y: 0 }, { x: 10, y: 0 }, 200);
  expect(f(100).x).toBeGreaterThan(5);
  let prev = -1;
  for (let t = 0; t <= 200; t += 10) {
    const x = f(t).x;
    expect(x).toBeGreaterThanOrEqual(prev);
    prev = x;
  }
});

test('tween: 길이 0이면 바로 끝 위치', () => {
  expect(tween({ x: 0, y: 0 }, { x: 3, y: 3 }, 0)(0)).toEqual({ x: 3, y: 3 });
});
