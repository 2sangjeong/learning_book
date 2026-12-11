import { describe, expect, test } from 'vitest';
import { choiceSpecFor } from '../../src/client/choiceSpec.js';
import type { Problem } from '../../src/logic/problem.js';

const eq: Problem = { kind: 'equation', a: 17, b: 8, sum: 25, eqChoices: [{ a: 17, b: 8 }, { a: 16, b: 8 }, { a: 17, b: 9 }], choices: [24, 25, 26] };

describe('choiceSpecFor(equation)', () => {
  test('식 단계(기본)에는 식 카드, 합 단계에는 숫자 카드', () => {
    expect(choiceSpecFor(eq)).toEqual({ kind: 'equations', choices: eq.kind === 'equation' ? eq.eqChoices : [] });
    expect(choiceSpecFor(eq, 'equation')).toEqual({ kind: 'equations', choices: eq.kind === 'equation' ? eq.eqChoices : [] });
    expect(choiceSpecFor(eq, 'sum')).toEqual({ kind: 'number', choices: [24, 25, 26] });
  });
  test('다른 문제는 단계와 상관없이 그대로', () => {
    expect(choiceSpecFor({ kind: 'count', n: 3, choices: [2, 3, 4] }, 'sum')).toEqual({ kind: 'number', choices: [2, 3, 4] });
  });
});

describe('choiceSpecFor(groups)', () => {
  test('groups는 숫자 카드', () => {
    expect(choiceSpecFor({ kind: 'groups', k: 4, m: 3, n: 12, answer: 3, choices: [2, 3, 4] })).toEqual({ kind: 'number', choices: [2, 3, 4] });
  });
});

describe('choiceSpecFor(sub)', () => {
  const sub: Problem = { kind: 'sub', a: 23, b: 5, diff: 18, choices: [17, 18, 19], tensChoices: [0, 1, 2], onesChoices: [7, 8, 9] };
  test('자리 choices가 있으면 places, 없으면 number', () => {
    expect(choiceSpecFor(sub)).toEqual({ kind: 'places', tens: [0, 1, 2], ones: [7, 8, 9] });
    expect(choiceSpecFor({ ...sub, tensChoices: undefined, onesChoices: undefined })).toEqual({ kind: 'number', choices: [17, 18, 19] });
  });
  test('한쪽 자리 choices만 있으면 number(add와 같은 규칙)', () => {
    expect(choiceSpecFor({ ...sub, onesChoices: undefined })).toEqual({ kind: 'number', choices: [17, 18, 19] });
  });
});

describe('choiceSpecFor(빼기 식)', () => {
  const minus: Problem = { kind: 'equation', op: '-', a: 17, b: 8, sum: 9, eqChoices: [{ a: 17, b: 8, op: '-' }, { a: 17, b: 8, op: '+' }, { a: 17, b: 7, op: '-' }], choices: [8, 9, 10] };
  test('빼기 문제의 식 카드는 op를 그대로 싣고(+ 카드 포함), 합(차) 단계는 숫자 카드', () => {
    expect(choiceSpecFor(minus)).toEqual({ kind: 'equations', choices: minus.kind === 'equation' ? minus.eqChoices : [] });
    const spec = choiceSpecFor(minus);
    expect(spec?.kind === 'equations' ? spec.choices.map((e) => e.op) : []).toEqual(['-', '+', '-']);
    expect(choiceSpecFor(minus, 'sum')).toEqual({ kind: 'number', choices: [8, 9, 10] });
  });
  test('2권 식 카드에는 op가 없다', () => {
    const spec = choiceSpecFor(eq);
    expect(spec?.kind === 'equations' ? spec.choices.every((e) => !('op' in e)) : false).toBe(true);
  });
});

describe('choiceSpecFor(곱하기 식, M8.1 §1.3)', () => {
  const times: Problem = { kind: 'equation', op: 'x', a: 4, b: 3, sum: 12, eqChoices: [], eachChoices: [2, 3, 4, 5], groupChoices: [2, 3, 4, 5], choices: [11, 12, 13] };
  test("op 'x'의 식 단계는 두 줄 카드 groupsOf(개씩·묶음), 곱 단계는 숫자 카드", () => {
    expect(choiceSpecFor(times)).toEqual({ kind: 'groupsOf', each: [2, 3, 4, 5], groups: [2, 3, 4, 5] });
    expect(choiceSpecFor(times, 'equation')).toEqual({ kind: 'groupsOf', each: [2, 3, 4, 5], groups: [2, 3, 4, 5] });
    expect(choiceSpecFor(times, 'sum')).toEqual({ kind: 'number', choices: [11, 12, 13] });
  });
  test("op 'x'인데 두 줄 카드 배열이 없으면 식 카드로 새지 않고 오류를 던진다", () => {
    expect(() => choiceSpecFor({ ...times, eachChoices: undefined } as Problem)).toThrow('eachChoices');
    expect(() => choiceSpecFor({ ...times, groupChoices: undefined } as Problem)).toThrow('groupChoices');
  });
  test('덧셈·빼기 식은 지금처럼 식 카드(groupsOf가 아니다)', () => {
    expect(choiceSpecFor(eq, 'equation')?.kind).toBe('equations');
    expect(choiceSpecFor({ kind: 'equation', op: '-', a: 17, b: 8, sum: 9, eqChoices: [{ a: 17, b: 8, op: '-' }], choices: [9] }, 'equation')?.kind).toBe('equations');
  });
});
