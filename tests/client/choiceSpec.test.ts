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
