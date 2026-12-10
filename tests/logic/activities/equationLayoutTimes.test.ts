import { describe, expect, test } from 'vitest';
import { layoutTimes, timesScene, UNIT_PITCH } from '../../../src/logic/activities/equationLayout.js';

// 그림을 식으로 곱하기(op 'x'): 접시 m개를 둥근 칸으로 한 줄, 칸마다 점 k개(최대 3열). 2·3권 배치는 equationLayout(Sub).test.ts가 지킨다.
const inside = (p: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }): boolean => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;
const minDist = (ps: Array<{ x: number; y: number }>): number => Math.min(...ps.flatMap((p, i) => ps.slice(i + 1).map((q) => Math.hypot(p.x - q.x, p.y - q.y))));

describe('layoutTimes', () => {
  test('4×3: 접시 칸 3개, 칸마다 점 4개, 접시 사이 간격 ≥ 점 간격 × 2', () => {
    const l = layoutTimes(4, 3);
    expect(l.boxes).toHaveLength(3);
    expect(l.dots).toHaveLength(3);
    for (const d of l.dots) expect(d).toHaveLength(4);
    for (let i = 1; i < l.boxes.length; i++) {
      const gap = (l.boxes[i] as { x: number }).x - ((l.boxes[i - 1] as { x: number; w: number }).x + (l.boxes[i - 1] as { w: number }).w);
      expect(gap).toBeGreaterThanOrEqual(UNIT_PITCH * 2);
    }
  });
  test('점은 모두 자기 칸 안에 있고 같은 칸의 점끼리는 점 간격(1.0)만큼 떨어진다', () => {
    for (const [k, m] of [[2, 2], [3, 4], [4, 3], [5, 5]] as const) {
      const l = layoutTimes(k, m);
      l.dots.forEach((d, i) => {
        for (const p of d) expect(inside(p, l.boxes[i] as never)).toBe(true);
        expect(minDist(d)).toBeCloseTo(UNIT_PITCH);
      });
      for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) if (i !== j) for (const p of l.dots[i] as never[]) expect(inside(p, l.boxes[j] as never)).toBe(false);
    }
  });
  test('점은 최대 3열: k=2는 한 줄 2열, k=4는 3열 + 1개 줄, k=5는 3열 + 2개 줄', () => {
    const shape = (k: number): [number, number] => {
      const d = layoutTimes(k, 2).dots[0] as Array<{ x: number; y: number }>;
      return [new Set(d.map((p) => p.x)).size, new Set(d.map((p) => p.y)).size];
    };
    expect(shape(2)).toEqual([2, 1]);
    expect(shape(3)).toEqual([3, 1]);
    expect(shape(4)).toEqual([3, 2]);
    expect(shape(5)).toEqual([3, 2]);
  });
  test('접시 칸은 같은 높이·같은 줄, 왼쪽에서 오른쪽, 이어서 = 와 합 칸이 한 줄이고 범위는 글자 줄까지 담는다', () => {
    for (const [k, m] of [[2, 3], [5, 5]] as const) {
      const l = layoutTimes(k, m);
      for (const b of l.boxes) {
        expect(b.y).toBe(l.boxes[0]?.y);
        expect(b.h).toBe(l.boxes[0]?.h);
      }
      const last = l.boxes[m - 1] as { x: number; w: number };
      expect(l.equals.x).toBeGreaterThan(last.x + last.w);
      expect(l.equals.x).toBeLessThan(l.sum.x);
      expect(l.sum.y).toBe(l.boxes[0]?.y);
      expect(l.labelY).toBeGreaterThan(l.boxes[0]!.y + l.boxes[0]!.h);
      expect(l.extent.x + l.extent.w).toBeCloseTo(l.sum.x + l.sum.w);
      expect(l.extent.y + l.extent.h).toBeGreaterThan(l.labelY);
    }
  });
});

describe('timesScene', () => {
  const texts = (shown: { numbers: boolean; sum: boolean }) => Object.fromEntries(timesScene(4, 3, shown).texts.map((t) => [t.id, t.text]));
  test('칸은 접시 3개(p0..p2)와 합 칸, 접시 칸은 점 id 앞부분(p{i}u)을 가리키고 반지름이 크다', () => {
    const s = timesScene(4, 3, { numbers: false, sum: false });
    expect(s.boxes.map((b) => b.id)).toEqual(['p0', 'p1', 'p2', 'sum']);
    expect(s.boxes.map((b) => b.pieces)).toEqual(['p0u', 'p1u', 'p2u', '']);
    for (const b of s.boxes.slice(0, 3)) expect(b.radius).toBeGreaterThan(1.5);
  });
  test('처음엔 = · ?만, 식을 맞히면 칸 아래 "4 × 3"(U+00D7), 합을 맞히면 ? 자리에 12', () => {
    expect(texts({ numbers: false, sum: false })).toEqual({ equals: '=', answer: '?' });
    expect(texts({ numbers: true, sum: false })).toEqual({ equals: '=', answer: '?', label: '4 \u00d7 3' });
    expect(texts({ numbers: true, sum: true })).toEqual({ equals: '=', answer: '12', label: '4 \u00d7 3' });
  });
  test('단계가 바뀌어도 범위(extent)는 같다', () => {
    expect(timesScene(4, 3, { numbers: false, sum: false }).extent).toEqual(timesScene(4, 3, { numbers: true, sum: true }).extent);
  });
});
