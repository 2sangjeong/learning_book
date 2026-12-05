import { describe, expect, test } from 'vitest';
import { ContentError } from '../../src/content/errors.js';
import { makeChoices } from '../../src/logic/choices.js';
import { createRng } from '../../src/logic/rng.js';

describe('makeChoices', () => {
  test('정답 1개, count개, 모두 다름, 범위 안', () => {
    const c = makeChoices(1, { count: 3, distractors: [-2, -1, 1, 2] }, [0, 30], createRng(1));
    expect(c).toHaveLength(3);
    expect(c.filter((x) => x === 1)).toHaveLength(1);
    expect(new Set(c).size).toBe(3);
    expect(c.every((x) => x >= 0 && x <= 30)).toBe(true);
  });

  test('오답은 distractors에서 나온다(후보가 충분할 때)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const c = makeChoices(10, { count: 3, distractors: [-2, -1, 1, 2] }, [0, 30], createRng(seed));
      for (const x of c) expect([8, 9, 10, 11, 12]).toContain(x);
    }
  });

  test('후보가 모자라면 ±3 이상으로 넓힌다', () => {
    const c = makeChoices(0, { count: 3, distractors: [-1] }, [0, 30], createRng(1));
    expect(c).toHaveLength(3);
    expect(new Set(c).size).toBe(3);
    expect(c).toContain(0);
    expect(c.filter((x) => x !== 0).every((x) => x >= 3)).toBe(true);
  });

  test('distractor 0과 범위 밖 값은 쓰지 않는다', () => {
    const c = makeChoices(29, { count: 3, distractors: [0, 5, 1, -1] }, [0, 30], createRng(4));
    expect(c.every((x) => x >= 0 && x <= 30)).toBe(true);
    expect(new Set(c).size).toBe(3);
  });

  test('범위가 좁아 불가능하면 ContentError', () => {
    expect(() => makeChoices(0, { count: 3, distractors: [1] }, [0, 1], createRng(1))).toThrow(ContentError);
  });

  test('정답 자리가 한곳에 몰리지 않는다', () => {
    const pos = [0, 0, 0];
    for (let seed = 1; seed <= 600; seed++) {
      const c = makeChoices(5, { count: 3, distractors: [-1, 1] }, [0, 30], createRng(seed));
      const i = c.indexOf(5);
      pos[i] = (pos[i] ?? 0) + 1;
    }
    for (const n of pos) expect(n).toBeGreaterThan(120);
  });
});
