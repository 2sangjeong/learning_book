import { describe, expect, test } from 'vitest';
import { ContentError } from '../../src/content/errors.js';
import { createGenerator, enumerateSpace } from '../../src/logic/generators/index.js';
import { judgeAnswer, problemKey, TAP_SUPPORTED, type Problem } from '../../src/logic/problem.js';
import { createRng } from '../../src/logic/rng.js';
import { steps } from '../fixtures/steps.js';

describe('enumerateSpace', () => {
  test('ten-frame-add 공간은 26개', () => {
    expect(enumerateSpace('ten-frame-add', steps.b2s2.generator)).toHaveLength(26);
  });

  test('count-objects: 세기 10 + 비교 90(left≠right)', () => {
    const s = enumerateSpace('count-objects', steps.b1s1.generator);
    expect(s.filter((p) => p.kind === 'count')).toHaveLength(10);
    expect(s.filter((p) => p.kind === 'compare')).toHaveLength(90);
    expect(s.some((p) => p.kind === 'compare' && p.left === p.right)).toBe(false);
  });

  test('ten-frame-fill 9개, bundle-ten 19개, place-value-build 21+21개, to-equation 143개(a=22,b=9는 합 31)', () => {
    expect(enumerateSpace('ten-frame-fill', steps.b1s2.generator)).toHaveLength(9);
    expect(enumerateSpace('bundle-ten', steps.b1s3.generator)).toHaveLength(19);
    const pv = enumerateSpace('place-value-build', steps.b1s4.generator);
    expect(pv.filter((p) => p.kind === 'build')).toHaveLength(21);
    expect(pv.filter((p) => p.kind === 'picture')).toHaveLength(21);
    expect(enumerateSpace('to-equation', steps.b2s4.generator)).toHaveLength(143);
  });

  test('combine(noCrossTen)과 cross-ten(mustCrossTen) 공간은 규칙대로', () => {
    let combine = 0;
    for (let a = 2; a <= 25; a++)
      for (let b = 1; b <= 5; b++) if (a + b >= 3 && a + b <= 29 && (a % 10) + b <= 9) combine++;
    expect(enumerateSpace('combine', steps.b2s1.generator)).toHaveLength(combine);
    let cross = 0;
    for (let a = 11; a <= 22; a++)
      for (let b = 2; b <= 9; b++) if (a + b >= 20 && a + b <= 30 && (a % 10) + b >= 10) cross++;
    expect(enumerateSpace('cross-ten', steps.b2s3.generator)).toHaveLength(cross);
  });

  test('mustCrossTen과 noCrossTen이 같이 true면 공간이 비어 ContentError', () => {
    const g = { ...steps.b2s2, generator: { ...steps.b2s2.generator, noCrossTen: true } };
    expect(enumerateSpace('ten-frame-add', g.generator)).toHaveLength(0);
    expect(() => createGenerator(g, createRng(1))).toThrow(ContentError);
  });
});

describe('createGenerator', () => {
  test('noRepeatLast가 공간보다 커도 멈추지 않고 창을 줄인다', () => {
    const g = createGenerator(
      { ...steps.b1s2, generator: { ...steps.b1s2.generator, a: [4, 5], noRepeatLast: 10 } },
      createRng(3),
    );
    const keys = Array.from({ length: 20 }, () => problemKey(g.next()));
    expect(keys.every((k, i) => i === 0 || k !== keys[i - 1])).toBe(true);
  });

  test('공간이 1개뿐이면 같은 문제를 계속 낸다', () => {
    const g = createGenerator(
      { ...steps.b1s2, generator: { ...steps.b1s2.generator, a: [4, 4], noRepeatLast: 3 } },
      createRng(3),
    );
    expect(Array.from({ length: 5 }, () => problemKey(g.next()))).toEqual(new Array(5).fill('fill:4'));
  });

  test('같은 시드 같은 문제 열', () => {
    const a = createGenerator(steps.b2s3, createRng(7));
    const b = createGenerator(steps.b2s3, createRng(7));
    for (let i = 0; i < 100; i++) expect(a.next()).toEqual(b.next());
  });

  test('compareRate 0.3: kind 비율이 대략 맞다', () => {
    const g = createGenerator(steps.b1s1, createRng(5));
    let cmp = 0;
    for (let i = 0; i < 4000; i++) if (g.next().kind === 'compare') cmp++;
    expect(cmp / 4000).toBeGreaterThan(0.27);
    expect(cmp / 4000).toBeLessThan(0.33);
  });

  test('pictureRate 0.5: build와 picture가 섞인다', () => {
    const g = createGenerator(steps.b1s4, createRng(5));
    let pic = 0;
    for (let i = 0; i < 4000; i++) if (g.next().kind === 'picture') pic++;
    expect(pic / 4000).toBeGreaterThan(0.46);
    expect(pic / 4000).toBeLessThan(0.54);
  });

  test('compare 설정이 없으면 세기만 낸다', () => {
    const { compare: _c, compareRate: _r, ...rest } = steps.b1s1.generator;
    const g = createGenerator({ ...steps.b1s1, generator: rest }, createRng(2));
    for (let i = 0; i < 50; i++) expect(g.next().kind).toBe('count');
  });

  test('비율 kind의 공간이 최근 창에 다 들어가도 멈추지 않는다', () => {
    const g = createGenerator(
      {
        ...steps.b1s1,
        generator: { ...steps.b1s1.generator, n: [1, 2], compare: { left: [1, 2], right: [1, 2] }, noRepeatLast: 3 },
      },
      createRng(8),
    );
    // 공간: count 2개 + compare(1,2),(2,1) 2개 = 4, 창 3
    const keys = Array.from({ length: 60 }, () => problemKey(g.next()));
    for (let i = 3; i < keys.length; i++) expect(keys.slice(i - 3, i)).not.toContain(keys[i]);
  });

  test('cross-ten은 자리별 선택지를, bundle은 자리별 선택지만 만든다', () => {
    const add = createGenerator(steps.b2s3, createRng(1)).next();
    expect(add.kind === 'add' && add.tensChoices?.length === 3 && add.onesChoices?.length === 3).toBe(true);
    const bun = createGenerator(steps.b1s3, createRng(1)).next();
    expect(bun.kind === 'bundle' && bun.tensChoices.length === 3 && bun.onesChoices.length === 3).toBe(true);
    const plain = createGenerator(steps.b2s2, createRng(1)).next();
    expect(plain.kind === 'add' && plain.tensChoices === undefined).toBe(true);
  });

  test('equation: 식 선택지는 정답 1개와 a±1 또는 b±1 오답', () => {
    const g = createGenerator(steps.b2s4, createRng(3));
    for (let i = 0; i < 200; i++) {
      const p = g.next();
      if (p.kind !== 'equation') throw new Error('kind');
      expect(p.eqChoices).toHaveLength(3);
      expect(p.eqChoices.filter((e) => e.a === p.a && e.b === p.b)).toHaveLength(1);
      for (const e of p.eqChoices) {
        if (e.a === p.a && e.b === p.b) continue;
        expect(Math.abs(e.a - p.a) + Math.abs(e.b - p.b)).toBe(1);
        expect(e.a + e.b).toBeLessThanOrEqual(30);
      }
    }
  });

  test('equation: 식 선택지를 만들 수 없으면 ContentError', () => {
    const cfg = { ...steps.b2s4.generator, a: [29, 29] as [number, number], b: [1, 1] as [number, number], sum: [30, 30] as [number, number], eqChoices: { count: 5 } };
    expect(() => createGenerator({ ...steps.b2s4, generator: cfg }, createRng(1)).next()).toThrow(ContentError);
  });
});

describe('problemKey / judgeAnswer', () => {
  test('problemKey 형식', () => {
    expect(problemKey({ kind: 'count', n: 7 })).toBe('count:7');
    expect(problemKey({ kind: 'compare', left: 3, right: 7 })).toBe('compare:3,7');
    expect(problemKey({ kind: 'fill', a: 3, answer: 7 })).toBe('fill:3');
    expect(problemKey({ kind: 'bundle', n: 23, tens: 2, ones: 3 })).toBe('bundle:23');
    expect(problemKey({ kind: 'build', n: 23 })).toBe('build:23');
    expect(problemKey({ kind: 'picture', n: 23 })).toBe('picture:23');
    expect(problemKey({ kind: 'add', a: 8, b: 5, sum: 13 })).toBe('add:8+5');
    expect(problemKey({ kind: 'equation', a: 17, b: 8, sum: 25 })).toBe('equation:17+8');
  });

  test('judgeAnswer: 모든 kind', () => {
    const add: Problem = { kind: 'add', a: 8, b: 5, sum: 13, choices: [12, 13, 15] };
    expect(judgeAnswer(add, 13)).toBe(true);
    expect(judgeAnswer(add, 12)).toBe(false);
    expect(judgeAnswer(add, { tens: 1, ones: 3 })).toBe(false); // 구조 질문이 없는 add
    const cross: Problem = { kind: 'add', a: 17, b: 8, sum: 25, choices: [24, 25, 26], tensChoices: [1, 2, 3], onesChoices: [4, 5, 6] };
    expect(judgeAnswer(cross, { tens: 2, ones: 5 })).toBe(true);
    expect(judgeAnswer(cross, { tens: 1, ones: 15 })).toBe(false);
    expect(judgeAnswer(cross, { tens: 2, ones: 4 })).toBe(false);
    const bundle: Problem = { kind: 'bundle', n: 23, tens: 2, ones: 3, tensChoices: [1, 2, 3], onesChoices: [2, 3, 4] };
    expect(judgeAnswer(bundle, { tens: 2, ones: 3 })).toBe(true);
    expect(judgeAnswer(bundle, { tens: 3, ones: 3 })).toBe(false);
    const build: Problem = { kind: 'build', n: 23 };
    expect(judgeAnswer(build, { built: { rods: 2, ones: 3 } })).toBe(true);
    expect(judgeAnswer(build, { built: { rods: 1, ones: 13 } })).toBe(false);
    expect(judgeAnswer(build, { built: { rods: 2, ones: 2 } })).toBe(false);
    const cmp: Problem = { kind: 'compare', left: 3, right: 7 };
    expect(judgeAnswer(cmp, 'right')).toBe(true);
    expect(judgeAnswer(cmp, 'left')).toBe(false);
    expect(judgeAnswer({ kind: 'compare', left: 9, right: 2 }, 'left')).toBe(true);
    const eq: Problem = { kind: 'equation', a: 17, b: 8, sum: 25, eqChoices: [], choices: [] };
    expect(judgeAnswer(eq, { a: 17, b: 8 })).toBe(true);
    expect(judgeAnswer(eq, { a: 8, b: 17 })).toBe(false);
    expect(judgeAnswer(eq, 25)).toBe(true);
    expect(judgeAnswer(eq, 24)).toBe(false);
    expect(judgeAnswer({ kind: 'count', n: 7, choices: [] }, 7)).toBe(true);
    expect(judgeAnswer({ kind: 'fill', a: 3, answer: 7, choices: [] }, 7)).toBe(true);
    expect(judgeAnswer({ kind: 'picture', n: 23, choices: [] }, 23)).toBe(true);
  });

  test('judgeAnswer: 맞지 않는 답 모양은 false', () => {
    expect(judgeAnswer({ kind: 'count', n: 7, choices: [] }, 'left')).toBe(false);
    expect(judgeAnswer({ kind: 'compare', left: 3, right: 7 }, 7)).toBe(false);
    expect(judgeAnswer({ kind: 'build', n: 3 }, 3)).toBe(false);
    expect(judgeAnswer({ kind: 'bundle', n: 23, tens: 2, ones: 3, tensChoices: [], onesChoices: [] }, 23)).toBe(false);
    expect(judgeAnswer({ kind: 'equation', a: 1, b: 2, sum: 3, eqChoices: [], choices: [] }, { tens: 0, ones: 3 })).toBe(false);
  });

  test('TAP_SUPPORTED는 count-objects만', () => {
    expect([...TAP_SUPPORTED]).toEqual(['count-objects']);
  });
});
