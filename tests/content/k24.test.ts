// K24: "×"(U+00D7)와 읽는 말 "곱하기"는 math.b4.s5 밖의 말풍선 문장(lines)과 식 카드에 0건이다(권 제목·아이콘은 대상이 아니다).
import { describe, expect, test } from 'vitest';
import { equationLabel, choiceSpecFor } from '../../src/client/choiceSpec.js';
import { loadContentFile } from '../../src/content/loader.js';
import type { StepDef } from '../../src/content/types.js';
import { buildProblem, enumerateSpace } from '../../src/logic/generators/index.js';
import { createRng } from '../../src/logic/rng.js';
import { REAL_CONTENT } from '../fixtures/paths.js';

const TIMES = '\u00d7';
const WORD = '곱하기';
const STEPS: StepDef[] = loadContentFile(REAL_CONTENT).books.flatMap((b) => b.steps);
const S5 = 'math.b4.s5';
const textsOf = (s: StepDef): string[] => Object.values(s.lines).flatMap((frags) => frags.flatMap((f) => [f.text, f.say ?? '']));
const linesWith = (s: StepDef, needle: string): string[] => Object.entries(s.lines).filter(([, frags]) => frags.some((f) => f.text.includes(needle) || (f.say ?? '').includes(needle))).map(([k]) => k).sort();

describe('K24 말풍선 문장', () => {
  test('내용에 math.b4.s5가 있고 앞의 단계들도 읽었다(검사가 비어 있지 않다)', () => {
    expect(STEPS.some((s) => s.id === S5)).toBe(true);
    expect(STEPS.filter((s) => s.id !== S5).length).toBeGreaterThanOrEqual(16);
  });
  test(`${S5} 밖 모든 단계의 lines(text·say)에 "×"·"곱하기" 0건`, () => {
    for (const s of STEPS.filter((x) => x.id !== S5)) {
      for (const t of textsOf(s)) {
        expect(t, `${s.id}: ${t}`).not.toContain(TIMES);
        expect(t, `${s.id}: ${t}`).not.toContain(WORD);
      }
    }
  });
  test(`${S5}에서는 readTimes·equation에만 "×"(화면)와 "곱하기"(읽는 말)가 있다`, () => {
    const s5 = STEPS.find((s) => s.id === S5) as StepDef;
    expect(linesWith(s5, TIMES)).toEqual(['equation', 'readTimes']);
    expect(linesWith(s5, WORD)).toEqual(['equation', 'readTimes']);
    for (const f of Object.values(s5.lines).flat()) {
      if (f.text.includes(TIMES)) expect(f.say).toBe(' 곱하기 ');
      expect(/[x*]/i.test(f.text) && !/^\{[a-z0-9]+\}$/.test(f.text), f.text).toBe(false); // 글자는 U+00D7만, ASCII x·*는 쓰지 않는다
    }
  });
});

describe('K24 식 카드', () => {
  test('equationLabel: 더하기 +, 빼기 U+2212, 곱하기 U+00D7, op 없으면 +', () => {
    expect(equationLabel({ a: 17, b: 8 })).toBe('17 + 8');
    expect(equationLabel({ a: 17, b: 8, op: '+' })).toBe('17 + 8');
    expect(equationLabel({ a: 23, b: 5, op: '-' })).toBe('23 \u2212 5');
    expect(equationLabel({ a: 4, b: 3, op: 'x' })).toBe('4 \u00d7 3');
  });
  test(`카드 글자 "×"는 op 'x'(${S5})에서만: 모든 단계의 모든 문제에서 확인한다`, () => {
    const rng = createRng(24);
    let withTimes = 0;
    for (const step of STEPS) {
      for (const seed of enumerateSpace(step.activity, step.generator)) {
        const p = buildProblem(step, seed, rng);
        const spec = choiceSpecFor(p, 'equation');
        if (spec?.kind === 'equations') {
          for (const e of spec.choices) {
            const label = equationLabel(e);
            expect(label.includes(TIMES), `${step.id} ${label}`).toBe(e.op === 'x');
            if (e.op === 'x') withTimes++;
            if (e.op === 'x') expect(step.id).toBe(S5);
          }
        }
        // 숫자 카드·합 카드에는 기호가 없다
        for (const c of spec?.kind === 'number' ? spec.choices : []) expect(String(c)).not.toContain(TIMES);
        const sumSpec = choiceSpecFor(p, 'sum');
        if (sumSpec?.kind === 'number') for (const c of sumSpec.choices) expect(String(c)).not.toContain(TIMES);
      }
    }
    expect(withTimes).toBeGreaterThan(0); // 검사가 곱셈 카드에 실제로 닿는다
  });
});
