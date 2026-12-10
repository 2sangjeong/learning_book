// math.b4.s5(그림을 식으로 ×)의 문장: 계획 §1.5의 확정 문구(화면)와 읽는 말(아빠 결정 2026-12-10)을 내용 JSON에서 그대로 확인한다.
import { describe, expect, test } from 'vitest';
import { loadContentFile } from '../../src/content/loader.js';
import { renderLine } from '../../src/logic/lines.js';
import { REAL_CONTENT } from '../fixtures/paths.js';

const content = loadContentFile(REAL_CONTENT);
const step = content.books.flatMap((b) => b.steps).find((s) => s.id === 'math.b4.s5');
const r = (line: string, vars: Record<string, number>) => renderLine((step as NonNullable<typeof step>).lines[line] ?? [], vars);
const eq = (a: number, b: number) => ({ a, b, sum: a * b, r3: b >= 3 ? 1 : 0, r4: b >= 4 ? 1 : 0, r5: b >= 5 ? 1 : 0 });

describe('math.b4.s5 문장', () => {
  test('단계 정의: 제목, to-equation, 숙달 3회·확인 없음, op "x", 4권의 5번째 단계', () => {
    expect(step?.title).toBe('그림을 식으로');
    expect(step?.activity).toBe('to-equation');
    expect(step?.mastery).toEqual({ requiredCleanSolves: 3, parentConfirm: false });
    expect(step?.generator).toEqual({ op: 'x', a: [2, 5], b: [2, 5], sum: [4, 30], noRepeatLast: 5, eqChoices: { count: 3 }, choices: { count: 3, distractors: [-2, -1, 1, 2] } });
    expect(content.books.find((b) => b.id === 'math.b4')?.steps.map((s) => s.id)).toEqual(['math.b4.s1', 'math.b4.s2', 'math.b4.s3', 'math.b4.s4', 'math.b4.s5']);
  });
  test('introPicture: "4씩 3묶음이네." 읽기 "넷씩 세 묶음이네."(화면은 붙여 쓰고 읽기는 띄운다, M8-6)', () => {
    expect(r('introPicture', eq(4, 3))).toMatchObject({ display: '4씩 3묶음이네.', speech: '넷씩 세 묶음이네.' });
    expect(r('introPicture', eq(2, 5))).toMatchObject({ speech: '둘씩 다섯 묶음이네.' });
    expect(r('introPicture', eq(5, 2))).toMatchObject({ speech: '다섯씩 두 묶음이네.' });
  });
  test('askEquation·ask·help', () => {
    expect(r('askEquation', eq(4, 3)).display).toBe('어떤 식일까?');
    expect(r('ask', eq(4, 3)).display).toBe('모두 몇 개일까?');
    expect(r('help', eq(4, 3)).display).toBe('같이 세어 볼까?');
  });
  test('readTimes: "4씩 3묶음, 4의 3배, 4 × 3" 읽기 "넷씩 세 묶음, 사의 세 배, 사 곱하기 삼"(M8-6)', () => {
    expect(r('readTimes', eq(4, 3))).toMatchObject({ display: '4씩 3묶음, 4의 3배, 4 \u00d7 3', speech: '넷씩 세 묶음, 사의 세 배, 사 곱하기 삼' });
  });
  test('equation: 곱셈식과 반복 덧셈 식을 같이, m에 따라 더하는 수가 늘어난다', () => {
    expect(r('equation', eq(4, 3))).toMatchObject({ display: '4 \u00d7 3 = 12, 4 + 4 + 4 = 12', speech: '사 곱하기 삼은 십이, 사 더하기 사 더하기 사는 십이' });
    expect(r('equation', eq(5, 2)).display).toBe('5 \u00d7 2 = 10, 5 + 5 = 10');
    expect(r('equation', eq(2, 5)).display).toBe('2 \u00d7 5 = 10, 2 + 2 + 2 + 2 + 2 = 10');
  });
});
