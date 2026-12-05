import { describe, expect, test } from 'vitest';
import { createRng } from '../../src/logic/rng.js';

describe('createRng', () => {
  test('같은 시드 같은 수열', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });

  test('시드가 다르면 수열이 다르다', () => {
    const a = createRng(1);
    const b = createRng(2);
    const same = Array.from({ length: 20 }, () => a.next() === b.next()).every(Boolean);
    expect(same).toBe(false);
  });

  test('next는 [0,1) 안이다', () => {
    const r = createRng(9);
    for (let i = 0; i < 5000; i++) {
      const x = r.next();
      expect(x >= 0 && x < 1).toBe(true);
    }
  });

  test('int(1,6) 균등 ±5%', () => {
    const r = createRng(2024);
    const freq = new Array<number>(7).fill(0);
    for (let i = 0; i < 60000; i++) {
      const v = r.int(1, 6);
      freq[v] = (freq[v] ?? 0) + 1;
    }
    expect(freq[0]).toBe(0);
    for (let v = 1; v <= 6; v++) {
      expect(freq[v]).toBeGreaterThanOrEqual(9500);
      expect(freq[v]).toBeLessThanOrEqual(10500);
    }
  });

  test('int(min>max)은 RangeError', () => {
    expect(() => createRng(1).int(3, 2)).toThrow(RangeError);
  });

  test('int(5,5)는 항상 5', () => {
    const r = createRng(1);
    expect(Array.from({ length: 10 }, () => r.int(5, 5))).toEqual(new Array(10).fill(5));
  });

  test('pick은 원소 중 하나, 빈 배열은 RangeError', () => {
    const r = createRng(5);
    for (let i = 0; i < 100; i++) expect(['a', 'b', 'c']).toContain(r.pick(['a', 'b', 'c']));
    expect(() => r.pick([])).toThrow(RangeError);
  });

  test('shuffle은 순열이며 원본을 바꾸지 않고 시드가 같으면 같다', () => {
    const src = [1, 2, 3, 4, 5, 6, 7, 8];
    const a = createRng(11).shuffle(src);
    const b = createRng(11).shuffle(src);
    expect(a).toEqual(b);
    expect([...a].sort((x, y) => x - y)).toEqual(src);
    expect(src).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
