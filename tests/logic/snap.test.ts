import { describe, expect, test } from 'vitest';
import { createFrame, isFull } from '../../src/logic/activities/frame.js';
import { snapTarget } from '../../src/logic/activities/snap.js';

const slots = createFrame('f', { x: 0, y: 0 });

describe('createFrame', () => {
  test('2줄 × 5칸, 간격 1.0, id는 prefix+번호', () => {
    expect(slots).toHaveLength(10);
    expect(slots.map((s) => s.id)).toEqual(Array.from({ length: 10 }, (_, i) => `f${i}`));
    expect(slots[0]?.center).toEqual({ x: 0, y: 0 });
    expect(slots[4]?.center).toEqual({ x: 4, y: 0 });
    expect(slots[5]?.center).toEqual({ x: 0, y: 1 });
    expect(slots[9]?.center).toEqual({ x: 4, y: 1 });
  });
  test('origin만큼 옮겨진다', () => {
    expect(createFrame('g', { x: 3, y: -2 })[6]?.center).toEqual({ x: 4, y: -1 });
  });
});

describe('isFull', () => {
  test('10칸이 모두 찼을 때만 true', () => {
    const all = new Set(slots.map((s) => s.id));
    expect(isFull(slots, all)).toBe(true);
    all.delete('f3');
    expect(isFull(slots, all)).toBe(false);
    expect(isFull(slots, new Set())).toBe(false);
  });
  test('칸이 없는 틀은 찬 것이 아니다', () => {
    expect(isFull([], new Set())).toBe(false);
  });
});

describe('snapTarget', () => {
  test.each([
    [0, 'f0'],
    [0.999, 'f0'],
    [1.0, 'f0'],
  ])('중심에서 %f 떨어지면 스냅', (d, want) => {
    expect(snapTarget({ x: d, y: 0 }, slots.slice(0, 1), new Set())).toBe(want);
  });
  test('1.001 떨어지면 null', () => {
    expect(snapTarget({ x: 1.001, y: 0 }, slots.slice(0, 1), new Set())).toBeNull();
  });
  test('찬 칸은 건너뛰고 가까운 빈 칸', () => {
    expect(snapTarget({ x: 0.1, y: 0 }, slots, new Set(['f0']))).toBe('f1');
  });
  test('가까운 칸이 모두 차면 반경 안의 다른 칸이 없어 null', () => {
    expect(snapTarget({ x: 0, y: 0 }, slots.slice(0, 1), new Set(['f0']))).toBeNull();
  });
  test('반경 인자를 따른다', () => {
    expect(snapTarget({ x: 1.5, y: 0 }, slots.slice(0, 1), new Set(), 2)).toBe('f0');
    expect(snapTarget({ x: 0.6, y: 0 }, slots.slice(0, 1), new Set(), 0.5)).toBeNull();
  });
  test('같은 거리면 앞 칸', () => {
    expect(snapTarget({ x: 0.5, y: 0 }, slots, new Set())).toBe('f0');
  });
  test('K4 속성: 10,000개 무작위 점에서 스냅 ⇔ 빈 칸 중심과의 거리 ≤ 1', () => {
    let s = 12345;
    const rnd = (): number => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
    const occupied = new Set(['f2', 'f7']);
    let snapped = 0;
    for (let i = 0; i < 10_000; i++) {
      const at = { x: rnd() * 8 - 2, y: rnd() * 5 - 1.5 };
      const free = slots.filter((c) => !occupied.has(c.id));
      const dists = free.map((c) => Math.sqrt((c.center.x - at.x) ** 2 + (c.center.y - at.y) ** 2));
      const near = Math.min(...dists);
      const got = snapTarget(at, slots, occupied);
      if (near <= 1) {
        snapped++;
        expect(got).toBe(free[dists.indexOf(near)]?.id);
      } else {
        expect(got).toBeNull();
      }
    }
    expect(snapped).toBeGreaterThan(1000);
  });
});
