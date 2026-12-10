import { describe, expect, test } from 'vitest';
import { renderLine } from '../../src/logic/lines.js';
import { createGenerator } from '../../src/logic/generators/index.js';
import { createRng } from '../../src/logic/rng.js';
import type { Problem } from '../../src/logic/problem.js';
import { ALL_STEPS } from '../fixtures/steps.js';

/** 활동들이 줄에 넘기는 변수의 상위 집합(문제 하나에서 나온다). 줄이 모르는 변수를 쓰면 renderLine이 던진다. */
function varsFor(p: Problem): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(p)) if (typeof v === 'number') out[k] = v;
  const total = p.kind === 'add' || p.kind === 'equation' ? p.sum : 'n' in p ? p.n : 0;
  out['tens'] = p.kind === 'bundle' ? p.tens : Math.floor(total / 10);
  out['ones'] = p.kind === 'bundle' ? p.ones : total % 10;
  out['k'] = 'a' in p ? p.a : 0;
  if (p.kind === 'add') out['rest'] = p.sum - 10;
  if (p.kind === 'equation' && p.op === 'x') {
    for (const r of [3, 4, 5]) out[`r${String(r)}`] = p.b >= r ? 1 : 0; // 곱하기 식의 반복 덧셈(4권 5단계)
  }
  if (p.kind === 'groups') {
    out['count'] = p.n; // 뛰어 세기의 countTick
    for (const r of [3, 4, 5]) out[`r${String(r)}`] = p.m >= r ? 1 : 0; // 몇씩 몇 묶음의 반복 덧셈 식
  }
  return out;
}

describe('모든 줄의 읽는 말에는 아라비아 숫자가 없다(식은 한자어 조각으로 읽는다)', () => {
  for (const step of ALL_STEPS) {
    test(`${step.id} ${step.title}`, () => {
      const gen = createGenerator(step, createRng(11));
      const problems = Array.from({ length: 15 }, () => gen.next());
      for (const [key, frags] of Object.entries(step.lines)) {
        for (const p of problems) {
          const line = renderLine(frags, varsFor(p));
          expect(line.speech, `${step.id}.${key}`).not.toMatch(/\d/);
          expect(line.speech.trim(), `${step.id}.${key}`).not.toBe('');
        }
      }
    });
  }
  test('화면 글자(display)는 그대로 숫자를 보여 준다: 식 줄은 17 + 8 = 25', () => {
    const step = ALL_STEPS.find((s) => s.id === 'math.b2.s4')!;
    const line = renderLine(step.lines['equation']!, { a: 17, b: 8, sum: 25 });
    expect(line.display).toBe('17 + 8 = 25');
    expect(line.speech).toBe('십칠 더하기 팔은 이십오');
  });
});
