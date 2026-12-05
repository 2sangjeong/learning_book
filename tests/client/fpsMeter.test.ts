import { describe, expect, test } from 'vitest';
import { createFpsMeter } from '../../src/client/probe/fpsMeter.js';

const feed = (m: ReturnType<typeof createFpsMeter>, stepMs: number, untilMs = 30000): void => {
  // 부동소수 누적 오차로 마지막 틱이 빠지지 않도록 인덱스로 시각을 만든다.
  const n = Math.round(untilMs / stepMs);
  for (let i = 0; i <= n; i++) m.tick(i * stepMs);
};

test('16.667ms 간격 30초 → 평균 60±0.1', () => {
  const m = createFpsMeter();
  feed(m, 1000 / 60);
  const s = m.summary();
  expect(Math.abs(s.avg - 60)).toBeLessThan(0.1);
  expect(s.durationMs).toBeGreaterThanOrEqual(29990);
  expect(s.frames).toBeGreaterThanOrEqual(1799);
});

test('33.3ms 간격 → 평균 30', () => {
  const m = createFpsMeter();
  feed(m, 1000 / 30);
  expect(Math.abs(m.summary().avg - 30)).toBeLessThan(0.1);
});

test('한 번 멈춤(500ms)은 min에 드러난다', () => {
  const m = createFpsMeter();
  let t = 0;
  for (let i = 0; i < 300; i++) m.tick((t += 16));
  m.tick((t += 500));
  for (let i = 0; i < 300; i++) m.tick((t += 16));
  const s = m.summary();
  expect(s.min).toBeLessThanOrEqual(2.01);
  expect(s.avg).toBeGreaterThan(50);
});

describe('p5(하위 5% 순간 fps)', () => {
  test('고르면 평균과 같고, 느린 프레임이 5% 넘게 있으면 그 값에 가깝다', () => {
    const even = createFpsMeter();
    feed(even, 20, 2000);
    expect(even.summary().p5).toBeCloseTo(50, 5);

    const m = createFpsMeter();
    let t = 0;
    m.tick(t);
    for (let i = 0; i < 100; i++) m.tick((t += i % 10 === 0 ? 100 : 10));
    expect(m.summary().p5).toBeCloseTo(10, 5);
  });
});

describe('표본이 모자랄 때', () => {
  test('tick이 없거나 한 번이면 모두 0', () => {
    const zero = { avg: 0, min: 0, p5: 0, frames: 0, durationMs: 0 };
    const m = createFpsMeter();
    expect(m.summary()).toEqual(zero);
    m.tick(100);
    expect(m.summary()).toEqual(zero);
  });

  test('시간이 거꾸로 가거나 같은 틱은 무시한다', () => {
    const m = createFpsMeter();
    m.tick(100);
    m.tick(100);
    m.tick(90);
    m.tick(120);
    const s = m.summary();
    expect(s.frames).toBe(1);
    expect(s.durationMs).toBe(20);
  });
});
