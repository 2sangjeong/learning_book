import { describe, expect, test } from 'vitest';
import { layoutSubtraction, subtractionScene } from '../../../src/logic/activities/equationLayout.js';

describe('layoutSubtraction', () => {
  test('23−5: 막대 1, 풀린 10개(2×5), 낱개 3, 빗금 = 낱개 3 + 풀린 10의 끝 2', () => {
    const l = layoutSubtraction(23, 5);
    expect(l.rods).toHaveLength(1);
    expect(l.ten).toHaveLength(10);
    expect(l.ones).toHaveLength(3);
    expect(l.struck).toEqual({ ten: 2, ones: 3 });
    // 풀린 10은 5열 2줄
    expect(new Set(l.ten.map((p) => p.x)).size).toBe(5);
    expect(new Set(l.ten.map((p) => p.y)).size).toBe(2);
  });
  test('17−3: 막대 1, 풀린 10 없음, 빗금 = 낱개 끝 3', () => {
    const l = layoutSubtraction(17, 3);
    expect(l.rods).toHaveLength(1);
    expect(l.ten).toHaveLength(0);
    expect(l.ones).toHaveLength(7);
    expect(l.struck).toEqual({ ten: 0, ones: 3 });
  });
  test('30−4: 받아내림이면 막대 하나가 풀려 막대 2, 풀린 10, 낱개 0, 빗금은 풀린 10의 끝 4', () => {
    const l = layoutSubtraction(30, 4);
    expect([l.rods.length, l.ten.length, l.ones.length]).toEqual([2, 10, 0]);
    expect(l.struck).toEqual({ ten: 4, ones: 0 });
  });
  test('11−2: 막대 0, 풀린 10, 낱개 1 모두 빗금, 풀린 10의 끝 1', () => {
    const l = layoutSubtraction(11, 2);
    expect([l.rods.length, l.ten.length, l.ones.length]).toEqual([0, 10, 1]);
    expect(l.struck).toEqual({ ten: 1, ones: 1 });
  });
  test('막대 → 풀린 10 → 낱개 순서로 왼쪽에서 오른쪽, 모두 칸 안에 있고 칸과 = 와 합 칸이 한 줄', () => {
    for (const [a, b] of [[23, 5], [17, 3], [30, 9], [11, 2], [20, 5]] as const) {
      const l = layoutSubtraction(a, b);
      const maxX = (xs: Array<{ x: number }>): number => Math.max(...xs.map((p) => p.x));
      const minX = (xs: Array<{ x: number }>): number => Math.min(...xs.map((p) => p.x));
      if (l.rods.length > 0 && l.ten.length > 0) expect(maxX(l.rods)).toBeLessThan(minX(l.ten));
      if (l.ten.length > 0 && l.ones.length > 0) expect(maxX(l.ten)).toBeLessThan(minX(l.ones));
      if (l.rods.length > 0 && l.ones.length > 0) expect(maxX(l.rods)).toBeLessThan(minX(l.ones));
      for (const p of [...l.rods, ...l.ten, ...l.ones]) {
        expect(p.x).toBeGreaterThan(l.box.x);
        expect(p.x).toBeLessThan(l.box.x + l.box.w);
      }
      expect(l.equals.x).toBeGreaterThan(l.box.x + l.box.w);
      expect(l.equals.x).toBeLessThan(l.sum.x);
      expect(l.sum.y).toBe(l.box.y);
      expect(l.extent.x + l.extent.w).toBeCloseTo(l.sum.x + l.sum.w);
      expect(l.labelY).toBeGreaterThan(l.box.y + l.box.h);
    }
  });
});

describe('subtractionScene', () => {
  const texts = (a: number, b: number, shown: { numbers: boolean; sum: boolean }) => Object.fromEntries(subtractionScene(a, b, shown).texts.map((t) => [t.id, t.text]));
  test('처음엔 칸 둘(그림 칸, 합 칸)과 = · ?만', () => {
    const s = subtractionScene(23, 5, { numbers: false, sum: false });
    expect(s.boxes.map((b) => b.id)).toEqual(['a', 'sum']);
    expect(s.boxes[0]?.pieces).toBe('a');
    expect(texts(23, 5, { numbers: false, sum: false })).toEqual({ equals: '=', answer: '?' });
  });
  test('식을 맞히면 칸 아래에 "23 − 5"(U+2212), 차를 맞히면 ? 자리에 18', () => {
    expect(texts(23, 5, { numbers: true, sum: false })).toEqual({ equals: '=', answer: '?', label: '23 \u2212 5' });
    expect(texts(23, 5, { numbers: true, sum: true })).toEqual({ equals: '=', answer: '18', label: '23 \u2212 5' });
  });
  test('단계가 바뀌어도 범위(extent)는 같다', () => {
    expect(subtractionScene(23, 5, { numbers: false, sum: false }).extent).toEqual(subtractionScene(23, 5, { numbers: true, sum: true }).extent);
  });
  test('범위는 칸 아래 글자 줄까지 담는다', () => {
    const l = layoutSubtraction(23, 5);
    const e = subtractionScene(23, 5, { numbers: true, sum: true }).extent;
    expect(e.y + e.h).toBeGreaterThan(l.labelY);
  });
});
