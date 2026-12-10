import { describe, expect, test } from 'vitest';
import type { PieceView, SlotView } from '../../../src/logic/activities/contract.js';
import type { Problem } from '../../../src/logic/problem.js';
import {
  assertPlateProblem,
  countPlates,
  PLATE_PITCH,
  dropOnPlates,
  fullPlates,
  lockFullPlates,
  plateCenter,
  plateCounts,
  plateOf,
  plateSlots,
  plateView,
  pileHome,
  REF_CENTER,
  refSlots,
} from '../../../src/logic/activities/plateCore.js';

const unit = (id: string, slot: string | null, extra: Partial<PieceView> = {}): PieceView => ({
  id,
  kind: 'unit',
  slot,
  home: pileHome(Number(id.slice(1))),
  fixed: false,
  ...extra,
});

describe('접시 세기', () => {
  test('countPlates: 접시마다 낱말 하나, 강조 id plate:{i}, 접시 사이마다 문장 쉼(groupStarts 1..n−1)', () => {
    expect(countPlates([0, 2, 3], ['한 묶음', '두 묶음', '세 묶음', '네 묶음'])).toEqual({
      t: 'countTogether',
      spoken: ['한 묶음', '두 묶음', '세 묶음'],
      highlight: ['plate:0', 'plate:2', 'plate:3'],
      groupStarts: [1, 2],
    });
    expect(countPlates([1], ['하나'])).toMatchObject({ highlight: ['plate:1'], groupStarts: [] });
  });
});

describe('좌표', () => {
  test('접시 i의 중심은 (i × 4.6, 0), 기준 접시는 (9.2, −5.6)(접시 줄 위)이고 접시 0..4의 원판과 1.0 넘게 떨어진다', () => {
    expect(PLATE_PITCH).toBe(4.6);
    expect(plateCenter(0)).toEqual({ x: 0, y: 0 });
    expect(plateCenter(4).x).toBeCloseTo(18.4, 10);
    expect(REF_CENTER.x).toBeCloseTo(9.2, 10);
    expect(REF_CENTER.y).toBeCloseTo(-5.6, 10);
    for (let k = 2; k <= 5; k++) {
      for (let i = 0; i < 5; i++) {
        const c = plateCenter(i);
        const dist = Math.hypot(c.x - REF_CENTER.x, c.y - REF_CENTER.y);
        const gap = dist - plateView('a', c, k, 'open', true).radius - plateView('r', REF_CENTER, k, 'reference', true).radius;
        expect(gap, `k=${k} plate ${i}`).toBeGreaterThanOrEqual(1.0);
      }
    }
  });
  test('이웃 접시의 원판은 겹치지 않는다(9칸 접시 포함)', () => {
    for (const cells of [2, 3, 4, 5, 9]) expect(PLATE_PITCH - 2 * plateView('a', plateCenter(0), cells, 'open', true).radius, 'cells=' + cells).toBeGreaterThan(0);
  });
  test('더미 자리: i번째 (i % 7, 4.2 + ⌊i / 7⌋), 28개까지 4줄', () => {
    expect(pileHome(0)).toEqual({ x: 0, y: 4.2 });
    expect(pileHome(6)).toEqual({ x: 6, y: 4.2 });
    expect(pileHome(7)).toEqual({ x: 0, y: 5.2 });
    expect(pileHome(27)).toEqual({ x: 6, y: 7.2 });
  });
  test('칸은 접시 중심에 가운데 맞춘다: k=2 좌우 두 칸, k=3 한 줄, k=4 3칸 + 1칸 줄, k=5 3칸 + 2칸 줄', () => {
    const at = (k: number) => plateSlots(0, k).map((s) => [s.center.x, s.center.y]);
    expect(at(2)).toEqual([[-0.5, 0], [0.5, 0]]);
    expect(at(3)).toEqual([[-1, 0], [0, 0], [1, 0]]);
    expect(at(4)).toEqual([[-1, -0.5], [0, -0.5], [1, -0.5], [0, 0.5]]);
    expect(at(5)).toEqual([[-1, -0.5], [0, -0.5], [1, -0.5], [-0.5, 0.5], [0.5, 0.5]]);
  });
  test('9칸 접시는 3×3, id p{i}s{j}, zone plate:{i}', () => {
    const s = plateSlots(1, 9);
    expect(s).toHaveLength(9);
    expect(s.every((x) => x.zone === 'plate:1')).toBe(true);
    expect(s[0]?.id).toBe('p1s0');
    expect(s[0]?.center.x).toBeCloseTo(4.6 - 1, 10);
    expect(s[0]?.center.y).toBe(-1);
    expect(s[8]?.center.x).toBeCloseTo(4.6 + 1, 10);
    expect(s[8]?.center.y).toBe(1);
    expect(plateSlots(2, 5).map((x) => x.id)).toEqual(['p2s0', 'p2s1', 'p2s2', 'p2s3', 'p2s4']);
  });
  test('기준 접시의 칸은 ref{j}, zone plate:ref, 기준 접시 중심 둘레', () => {
    const s = refSlots(3);
    expect(s.map((x) => x.id)).toEqual(['ref0', 'ref1', 'ref2']);
    expect(s.every((x) => x.zone === 'plate:ref')).toBe(true);
    expect(s[0]?.center.x).toBeCloseTo(REF_CENTER.x - 1, 10);
    expect(s[0]?.center.y).toBeCloseTo(REF_CENTER.y, 10);
  });
  test('plateOf: 칸 id의 접시 번호(기준 접시·모르는 id는 null)', () => {
    expect(plateOf('p0s0')).toBe(0);
    expect(plateOf('p12s3')).toBe(12);
    expect(plateOf('ref0')).toBeNull();
    expect(plateOf('us3')).toBeNull();
    expect(plateOf(null)).toBeNull();
  });
});

describe('접시 모양', () => {
  test('원판 반지름은 쓰는 칸의 가장 먼 가장자리 + 0.7이라 k에 따라 다르다', () => {
    const r = (k: number) => plateView('plate:0', plateCenter(0), k, 'done', true).radius;
    expect(r(2)).toBeCloseTo(1.0 + 0.7, 10); // 칸 가장자리 x = ±1.0
    expect(r(3)).toBeCloseTo(1.5 + 0.7, 10);
    expect(r(4)).toBeCloseTo(1.5 + 0.7, 10);
    expect(r(9)).toBeCloseTo(1.5 + 0.7, 10);
    expect(r(2)).toBeLessThan(r(3));
  });
  test('id·중심·톤·칸 표시는 인자대로', () => {
    expect(plateView('plate:0', plateCenter(0), 4, 'done', false)).toMatchObject({ id: 'plate:0', center: { x: 0, y: 0 }, tone: 'done', showSlots: false });
  });
});

describe('assertPlateProblem', () => {
  const p = (k: number, m: number): Problem => ({ kind: 'groups', k, m, n: k * m, answer: m, choices: [] });
  test('k 상한은 인자(기본 5): 10씩 뛰어 세기는 maxK 10으로 받는다', () => {
    expect(() => assertPlateProblem('t', p(5, 5))).not.toThrow();
    expect(() => assertPlateProblem('t', p(10, 3))).toThrow(/k는 2\.\.5/);
    expect(() => assertPlateProblem('t', p(10, 3), 10)).not.toThrow();
    expect(() => assertPlateProblem('t', p(11, 2), 10)).toThrow(/k는 2\.\.10/);
    expect(() => assertPlateProblem('t', p(2, 6), 10)).toThrow(/m은 2\.\.5/);
  });
});

describe('놓기', () => {
  const slots: SlotView[] = [...plateSlots(0, 2), ...plateSlots(1, 2)];
  test('빈 칸 가까이 놓으면 붙는다(snap)', () => {
    const pieces = [unit('u0', null)];
    const r = dropOnPlates(pieces, slots, 'u0', slots[1]!.center);
    expect(r?.effect).toEqual({ t: 'snap', pieceId: 'u0', slot: 'p0s1' });
    expect(r?.pieces[0]?.slot).toBe('p0s1');
  });
  test('칸 밖에 놓으면 더미 제자리로(return, 칸 비움)', () => {
    const pieces = [unit('u0', 'p0s0')];
    const r = dropOnPlates(pieces, slots, 'u0', { x: 30, y: 30 });
    expect(r?.effect).toEqual({ t: 'return', pieceId: 'u0' });
    expect(r?.pieces[0]?.slot).toBeNull();
  });
  test('다른 접시의 빈 칸으로 옮길 수 있다', () => {
    const pieces = [unit('u0', 'p0s0')];
    const r = dropOnPlates(pieces, slots, 'u0', slots[2]!.center);
    expect(r?.pieces[0]?.slot).toBe('p1s0');
  });
  test('고정 조각과 없는 조각은 null(아무 일도 없다)', () => {
    const pieces = [unit('u0', 'p0s0', { fixed: true })];
    expect(dropOnPlates(pieces, slots, 'u0', slots[1]!.center)).toBeNull();
    expect(dropOnPlates(pieces, slots, 'nope', slots[1]!.center)).toBeNull();
  });
});

describe('센다', () => {
  const pieces: PieceView[] = [
    unit('u0', 'p0s0'),
    unit('u1', 'p0s1'),
    unit('u2', 'p2s0'),
    unit('u3', null),
    { id: 'b0', kind: 'unit', slot: 'ref0', home: { x: 0, y: 0 }, fixed: true },
  ];
  test('plateCounts: 블록이 든 접시의 블록 수 목록(번호순, 빈 접시·기준 접시 제외)', () => {
    expect(plateCounts(pieces)).toEqual([2, 1]);
  });
  test('fullPlates: k개가 찬 접시 번호', () => {
    expect(fullPlates(pieces, 2)).toEqual([0]);
    expect(fullPlates(pieces, 1)).toEqual([2]);
    expect(fullPlates(pieces, 3)).toEqual([]);
  });
  test('lockFullPlates: 찬 접시의 블록만 고정, 덜 찬 접시·더미는 그대로, 바뀐 게 없으면 같은 배열', () => {
    const locked = lockFullPlates(pieces, 2);
    expect(locked.map((p) => p.fixed)).toEqual([true, true, false, false, true]);
    expect(lockFullPlates(locked, 2)).toBe(locked);
  });
});
