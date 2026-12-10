import { describe, expect, test } from 'vitest';
import { breakTen } from '../../src/logic/activities/breakTen.js';
import type { SubProblem } from '../../src/logic/problem.js';
import { boundsOf } from '../../src/client/view3d/views/breakTen.js';

const problem: SubProblem = { kind: 'sub', a: 23, b: 5, diff: 18, choices: [17, 18, 19], tensChoices: [0, 1, 2], onesChoices: [7, 8, 9] };

describe('break-ten 뷰 범위', () => {
  test('막대가 풀려 사라져도 범위가 처음과 같다(화면이 움직이지 않는다)', () => {
    const s0 = breakTen.init(problem, { interaction: 'drag' });
    const s1 = breakTen.reduce(s0, { t: 'tap', pieceId: 'r0' });
    expect(s1.pieces.some((p) => p.id === 'r0')).toBe(false);
    expect(boundsOf(breakTen.pieces(s1), breakTen.slots(s1))).toEqual(boundsOf(breakTen.pieces(s0), breakTen.slots(s0)));
  });
  test('두 번째 틀(y 2.5)과 강(x 7..11)과 막대 자리(x -2, -3.5)가 범위에 들어간다', () => {
    const s = breakTen.init(problem, { interaction: 'drag' });
    const b = boundsOf(breakTen.pieces(s), breakTen.slots(s));
    const wider = boundsOf(breakTen.pieces(s).filter((p) => p.kind !== 'rod'), breakTen.slots(s));
    expect(b.minX).toBeLessThan(wider.minX); // 막대 자리가 왼쪽으로 범위를 넓힌다
    expect(b.maxX).toBeGreaterThanOrEqual(11);
    expect(b.maxY).toBeGreaterThanOrEqual(3.5);
  });
});
