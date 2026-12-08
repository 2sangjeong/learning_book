// 그림을 식으로: [앞 수 칸] + [뒤 수 칸] = [ ? ] 한 줄 배치 계산.
import { describe, expect, test } from 'vitest';
import { layoutEquation, equationScene, ANSWER_SIZE, BOX_GAP, SUM_BOX_W } from '../../../src/logic/activities/equationLayout.js';
import { ROD_HALF, ROD_LENGTH, UNIT_RADIUS } from '../../../src/logic/activities/geometry.js';

const CASES: Array<[number, number]> = [];
for (let a = 1; a <= 39; a += 1) for (const b of [1, 2, 5, 6, 9, 11]) if (a + b <= 39) CASES.push([a, b]);

describe('layoutEquation: 칸·기호·? 위치', () => {
  test('칸 셋(앞 수·뒤 수·?)은 한 줄(같은 y, 같은 높이)에 왼쪽부터 순서대로, 서로 겹치지 않는다', () => {
    for (const [a, b] of CASES) {
      const { boxes } = layoutEquation(a, b);
      expect(boxes.a.y).toBe(boxes.b.y);
      expect(boxes.b.y).toBe(boxes.sum.y);
      expect(boxes.a.h).toBe(boxes.sum.h);
      expect(boxes.a.x + boxes.a.w).toBeLessThan(boxes.b.x);
      expect(boxes.b.x + boxes.b.w).toBeLessThan(boxes.sum.x);
    }
  });
  test('+는 앞 칸과 뒤 칸 사이, =는 뒤 칸과 ? 칸 사이의 가운데에 있고, 기호 크기는 낱개 지름 이상이다', () => {
    for (const [a, b] of CASES) {
      const l = layoutEquation(a, b);
      expect(l.plus.x).toBeCloseTo(l.boxes.a.x + l.boxes.a.w + BOX_GAP / 2, 9);
      expect(l.equals.x).toBeCloseTo(l.boxes.b.x + l.boxes.b.w + BOX_GAP / 2, 9);
      expect(l.plus.y).toBeCloseTo(l.boxes.a.y + l.boxes.a.h / 2, 9);
      expect(l.equals.y).toBe(l.plus.y);
      expect(l.symbolSize).toBeGreaterThanOrEqual(UNIT_RADIUS * 2);
    }
  });
  test('조각은 모두 자기 칸 안에 있다: 앞 수(막대·낱개)는 앞 칸, 뒤 수 낱개는 뒤 칸', () => {
    for (const [a, b] of CASES) {
      const l = layoutEquation(a, b);
      const inside = (p: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }, hx: number, hy: number) =>
        p.x - hx >= r.x && p.x + hx <= r.x + r.w && p.y - hy >= r.y && p.y + hy <= r.y + r.h;
      for (const p of l.rods) expect(inside(p, l.boxes.a, ROD_HALF, ROD_LENGTH / 2)).toBe(true);
      for (const p of l.leftUnits) expect(inside(p, l.boxes.a, UNIT_RADIUS, UNIT_RADIUS)).toBe(true);
      for (const p of l.rightUnits) expect(inside(p, l.boxes.b, UNIT_RADIUS, UNIT_RADIUS)).toBe(true);
      expect(l.rods).toHaveLength(Math.floor(a / 10));
      expect(l.leftUnits).toHaveLength(a % 10);
      expect(l.rightUnits).toHaveLength(b);
    }
  });
  test('막대–낱개 간격은 칸 사이 간격의 절반보다 작다(한 묶음으로 읽힌다)', () => {
    for (const [a, b] of CASES) {
      const l = layoutEquation(a, b);
      if (l.rods.length === 0 || l.leftUnits.length === 0) continue;
      const rodRight = Math.max(...l.rods.map((p) => p.x)) + ROD_HALF;
      const unitLeft = Math.min(...l.leftUnits.map((p) => p.x)) - UNIT_RADIUS;
      const gap = unitLeft - rodRight;
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan((l.boxes.b.x - (l.boxes.a.x + l.boxes.a.w)) / 2);
    }
  });
  test('낱개끼리는 겹치지 않고, 막대끼리도 겹치지 않는다', () => {
    for (const [a, b] of CASES) {
      const l = layoutEquation(a, b);
      for (const group of [l.leftUnits, l.rightUnits]) {
        const keys = new Set(group.map((p) => p.x + ',' + p.y));
        expect(keys.size).toBe(group.length);
      }
      const xs = l.rods.map((p) => p.x);
      for (let i = 1; i < xs.length; i++) expect((xs[i] as number) - (xs[i - 1] as number)).toBeGreaterThan(ROD_HALF * 2);
    }
  });
  test('한 수만 있는 작은 칸도 숫자가 들어갈 만큼은 넓다', () => {
    const l = layoutEquation(1, 1);
    expect(l.boxes.a.w).toBeGreaterThanOrEqual(3);
    expect(l.boxes.b.w).toBeGreaterThanOrEqual(3);
  });
  test('전체 범위(extent)가 칸·기호·숫자 자리를 모두 담고, 가로가 세로 화면에서도 낱개 지름이 충분히 크게 줄어든다', () => {
    for (const [a, b] of CASES) {
      const l = layoutEquation(a, b);
      const { extent: e } = l;
      for (const r of [l.boxes.a, l.boxes.b, l.boxes.sum]) {
        expect(r.x).toBeGreaterThanOrEqual(e.x);
        expect(r.x + r.w).toBeLessThanOrEqual(e.x + e.w);
        expect(r.y).toBeGreaterThanOrEqual(e.y);
        expect(r.y + r.h).toBeLessThanOrEqual(e.y + e.h);
      }
      expect(l.labelY).toBeGreaterThan(l.boxes.a.y + l.boxes.a.h);
      expect(l.labelY).toBeLessThan(e.y + e.h);
    }
    // 가장 넓은 모양(막대 2 + 낱개 9 / 낱개 9)도 820px 폭에서 낱개 지름이 16px 이상
    const wide = layoutEquation(29, 9).extent;
    expect((820 * 0.95 * UNIT_RADIUS * 2) / (wide.w + 1.6)).toBeGreaterThanOrEqual(16);
  });
});

describe('? 칸의 합 글자', () => {
  test('가장 넓은 두 자리 합(숫자 폭 0.65em 넉넉히 잡아 39)도 칸 안쪽 여백 0.5를 남기고 들어간다', () => {
    for (let sum = 7; sum <= 39; sum++) {
      const t = equationScene(1, sum - 1, { numbers: true, sum: true }).texts.find((x) => x.id === 'answer')!;
      expect(t.text).toBe(String(sum));
      expect(t.text.length * 0.65 * ANSWER_SIZE).toBeLessThanOrEqual(SUM_BOX_W - 1);
    }
  });
  test('막대 높이는 칸 안에 들어간다(공용 치수 ROD_LENGTH)', () => {
    const l = layoutEquation(20, 1);
    expect(l.boxes.a.h).toBeGreaterThan(ROD_LENGTH);
  });
});

describe('equationScene: 단계별 표시', () => {
  const texts = (a: number, b: number, shown: { numbers: boolean; sum: boolean }) =>
    Object.fromEntries(equationScene(a, b, shown).texts.map((t) => [t.id, t.text]));
  test('처음: 칸 3개, +·=와 ?만 있다(숫자 없음)', () => {
    const s = equationScene(17, 8, { numbers: false, sum: false });
    expect(s.boxes.map((b) => b.id)).toEqual(['a', 'b', 'sum']);
    expect(texts(17, 8, { numbers: false, sum: false })).toEqual({ plus: '+', equals: '=', answer: '?' });
  });
  test('식 카드가 맞으면: 앞 칸 아래 앞 수, 뒤 칸 아래 뒤 수(? 그대로)', () => {
    expect(texts(17, 8, { numbers: true, sum: false })).toEqual({ plus: '+', equals: '=', answer: '?', a: '17', b: '8' });
    const s = equationScene(17, 8, { numbers: true, sum: false });
    const l = layoutEquation(17, 8);
    const t = (id: string) => s.texts.find((x) => x.id === id) as { x: number; y: number };
    expect(t('a').x).toBeCloseTo(l.boxes.a.x + l.boxes.a.w / 2, 9);
    expect(t('b').x).toBeCloseTo(l.boxes.b.x + l.boxes.b.w / 2, 9);
    expect(t('a').y).toBeGreaterThan(l.boxes.a.y + l.boxes.a.h);
    expect(t('a').y).toBe(l.labelY);
  });
  test('합이 맞으면: ? 자리에 합', () => {
    expect(texts(17, 8, { numbers: true, sum: true })).toEqual({ plus: '+', equals: '=', answer: '25', a: '17', b: '8' });
  });
  test('칸은 어느 단계에서나 같은 자리(그림이 움직이지 않는다)', () => {
    const first = equationScene(17, 8, { numbers: false, sum: false });
    const last = equationScene(17, 8, { numbers: true, sum: true });
    expect(last.boxes).toEqual(first.boxes);
    expect(last.extent).toEqual(first.extent);
  });
  test('칸마다 센 조각을 알아볼 접두사(pieces)를 가진다', () => {
    const s = equationScene(17, 8, { numbers: false, sum: false });
    expect(s.boxes.map((b) => [b.id, b.pieces])).toEqual([['a', 'a'], ['b', 'b'], ['sum', '']]);
  });
});
