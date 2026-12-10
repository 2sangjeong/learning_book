import { describe, expect, test } from 'vitest';
import { borrows, judgeAnswer, problemKey, type Problem } from '../../src/logic/problem.js';

const sub: Problem = { kind: 'sub', a: 23, b: 5, diff: 18, choices: [17, 18, 19], tensChoices: [0, 1, 2], onesChoices: [7, 8, 9] };

describe('groups 문제', () => {
  const p: Problem = { kind: 'groups', k: 4, m: 3, n: 12, answer: 3, choices: [2, 3, 4] };
  test('groups 키와 판정: 4x3, answer m=3', () => {
    expect(problemKey(p)).toBe('groups:4x3');
    expect(judgeAnswer(p, 3)).toBe(true);
    expect(judgeAnswer(p, 12)).toBe(false);
    expect(judgeAnswer(p, { plates: [4, 4, 4] })).toBe(true);
    expect(judgeAnswer(p, { plates: [4, 4, 4, 4] })).toBe(false);
    expect(judgeAnswer(p, { plates: [4, 4, 3] })).toBe(false);
    expect(judgeAnswer(p, { plates: [4, 4] })).toBe(false);
  });
  test('answer가 n인 문제는 n으로 판정하고, k·m을 바꾼 접시(3개씩 4접시)는 틀리다', () => {
    const skip: Problem = { kind: 'groups', k: 4, m: 3, n: 12, answer: 12, choices: [8, 12, 16] };
    expect(judgeAnswer(skip, 12)).toBe(true);
    expect(judgeAnswer(skip, 3)).toBe(false);
    expect(judgeAnswer(p, { plates: [3, 3, 3, 3] })).toBe(false);
  });
  test('groups가 아닌 문제의 판정과 키는 그대로다', () => {
    expect(judgeAnswer({ kind: 'count', n: 3, choices: [2, 3, 4] }, { plates: [3] })).toBe(false);
    expect(problemKey({ kind: 'equation', a: 17, b: 8, sum: 25, eqChoices: [], choices: [] })).toBe('equation:17+8');
  });
});

describe('sub 문제', () => {
  test('sub 키와 판정: 23-5', () => {
    const p = sub;
    expect(problemKey(p)).toBe('sub:23-5');
    expect(judgeAnswer(p, 18)).toBe(true);
    expect(judgeAnswer(p, 17)).toBe(false);
    expect(judgeAnswer(p, { tens: 1, ones: 8 })).toBe(true);
    expect(judgeAnswer(p, { tens: 0, ones: 18 })).toBe(false);
    expect(judgeAnswer(p, { tens: 2, ones: 8 })).toBe(false);
    expect(judgeAnswer({ ...p, tensChoices: undefined, onesChoices: undefined }, { tens: 1, ones: 8 })).toBe(false);
  });

  test('borrows: 23-5 참, 23-3 거짓, 10-3 참', () => {
    expect(borrows(23, 5)).toBe(true);
    expect(borrows(23, 3)).toBe(false);
    expect(borrows(10, 3)).toBe(true);
  });
});

describe('equation의 op', () => {
  const plus: Problem = { kind: 'equation', a: 17, b: 8, sum: 25, eqChoices: [{ a: 17, b: 8 }], choices: [25] };
  const minus: Problem = { kind: 'equation', op: '-', a: 17, b: 8, sum: 9, eqChoices: [{ a: 17, b: 8, op: '-' }], choices: [9] };

  test("키: op가 없으면 지금처럼 +, '-'면 equation:17-8", () => {
    expect(problemKey(plus)).toBe('equation:17+8');
    expect(problemKey(minus)).toBe('equation:17-8');
  });

  test('1·2권 식 답은 op 없이 {a, b}로 그대로 맞다(G8), 빼기 식 카드는 op가 같아야 맞다', () => {
    expect(judgeAnswer(plus, { a: 17, b: 8 })).toBe(true);
    expect(judgeAnswer(plus, { a: 17, b: 8, op: '+' })).toBe(true);
    expect(judgeAnswer(plus, { a: 17, b: 8, op: '-' })).toBe(false);
    expect(judgeAnswer(plus, 25)).toBe(true);
    expect(judgeAnswer(minus, { a: 17, b: 8, op: '-' })).toBe(true);
    expect(judgeAnswer(minus, { a: 17, b: 8 })).toBe(false);
    expect(judgeAnswer(minus, { a: 17, b: 8, op: '+' })).toBe(false);
    expect(judgeAnswer(minus, { a: 16, b: 8, op: '-' })).toBe(false);
    expect(judgeAnswer(minus, 9)).toBe(true);
  });
});
