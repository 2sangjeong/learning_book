import { describe, expect, test } from 'vitest';
import { ContentError } from '../../src/content/errors.js';
import { createGenerator, enumerateSpace, subEqChoices } from '../../src/logic/generators/index.js';
import { borrows, judgeAnswer, problemKey, TAP_SUPPORTED, type Problem } from '../../src/logic/problem.js';
import { createRng } from '../../src/logic/rng.js';
import { b3Inline, b4Inline, steps } from '../fixtures/steps.js';

describe('3권 sub 생성기(인라인 단계)', () => {
  test('enumerateSpace(take-away, b3.s1 값)은 120개이고 모두 a%10 ≥ b, diff ≥ 1', () => {
    const s = enumerateSpace('take-away', b3Inline.s1.generator);
    expect(s).toHaveLength(120);
    for (const p of s) {
      if (p.kind !== 'sub') throw new Error('kind');
      expect(borrows(p.a, p.b)).toBe(false);
      expect(p.diff).toBe(p.a - p.b);
      expect(p.diff).toBeGreaterThanOrEqual(1);
    }
  });

  test('enumerateSpace(break-ten, b3.s3 값)은 88개이고 모두 받아내림', () => {
    const s = enumerateSpace('break-ten', b3Inline.s3.generator);
    expect(s).toHaveLength(88);
    for (const p of s) {
      if (p.kind !== 'sub') throw new Error('kind');
      expect(borrows(p.a, p.b)).toBe(true);
      expect(p.diff).toBeGreaterThanOrEqual(1);
    }
  });

  test('enumerateSpace(ten-frame-take, a [10,10] b [1,9])는 9개', () => {
    const s = enumerateSpace('ten-frame-take', b3Inline.s2.generator);
    expect(s).toHaveLength(9);
    expect(s.map((p) => problemKey(p))).toContain('sub:10-3');
  });

  test("to-equation op '-': 씨앗은 op '-'이고 sum이 차(a-b)이며 키는 equation:a-b", () => {
    const s = enumerateSpace('to-equation', b3Inline.s4.generator);
    expect(s.length).toBeGreaterThan(0);
    for (const p of s) {
      if (p.kind !== 'equation') throw new Error('kind');
      expect(p.op).toBe('-');
      expect(p.sum).toBe(p.a - p.b);
      expect(problemKey(p)).toBe(`equation:${p.a}-${p.b}`);
    }
  });

  test('op 없는 to-equation 씨앗에는 op 키 자체가 없다(1·2권 불변)', () => {
    for (const p of enumerateSpace('to-equation', steps.b2s4.generator)) expect('op' in p).toBe(false);
  });

  test('break-ten 11-5: 막대 카드에 0이 있고 모든 카드가 0..3, 음수·중복 없음', () => {
    const gen = createGenerator({ ...b3Inline.s3, generator: { ...b3Inline.s3.generator, a: [11, 11], b: [5, 5], diff: [6, 6] } as never }, createRng(7));
    for (let i = 0; i < 50; i++) {
      const p = gen.next();
      if (p.kind !== 'sub' || p.tensChoices === undefined || p.onesChoices === undefined) throw new Error('place choices');
      expect(problemKey(p)).toBe('sub:11-5');
      expect(p.tensChoices).toContain(0);
      expect(new Set(p.tensChoices).size).toBe(p.tensChoices.length);
      for (const c of p.tensChoices) expect(c).toBeGreaterThanOrEqual(0);
      for (const c of p.tensChoices) expect(c).toBeLessThanOrEqual(3);
      expect(judgeAnswer(p, { tens: 0, ones: 6 })).toBe(true);
      expect(judgeAnswer(p, { tens: 1, ones: 6 })).toBe(false);
    }
  });

  test('sub에 placeChoices가 없으면 자리 선택지도 없다', () => {
    const p = createGenerator(b3Inline.s1, createRng(1)).next();
    if (p.kind !== 'sub') throw new Error('kind');
    expect(p.tensChoices).toBeUndefined();
    expect(p.onesChoices).toBeUndefined();
    expect(p.choices).toHaveLength(3);
    expect(p.choices).toContain(p.diff);
  });

  test("'-' 식 카드: 정답 1개, \"a + b\" 카드 1개, 나머지는 한 칸만 다른 뺄셈(b ≥ 1·차 ≥ 1·a ≤ 30)", () => {
    const gen = createGenerator(b3Inline.s4, createRng(3));
    for (let i = 0; i < 200; i++) {
      const p = gen.next();
      if (p.kind !== 'equation') throw new Error('kind');
      expect(p.eqChoices).toHaveLength(3);
      expect(p.eqChoices.filter((e) => judgeAnswer(p, { a: e.a, b: e.b, op: e.op as '+' | '-' }))).toHaveLength(1);
      expect(p.eqChoices.filter((e) => e.op === '+' && e.a === p.a && e.b === p.b)).toHaveLength(1);
      const minus = p.eqChoices.filter((e) => e.op === '-' && !(e.a === p.a && e.b === p.b));
      expect(minus).toHaveLength(1);
      for (const e of p.eqChoices.filter((x) => x.op === '-')) {
        expect(e.b).toBeGreaterThanOrEqual(1);
        expect(e.a - e.b).toBeGreaterThanOrEqual(1);
        expect(e.a).toBeLessThanOrEqual(30);
      }
      expect(Math.abs((minus[0]?.a ?? 0) - p.a) + Math.abs((minus[0]?.b ?? 0) - p.b)).toBe(1);
    }
  });

  test('subEqChoices(23,5,3): 정답·"23 + 5"·한 수만 1 다른 뺄셈, 모자라면 ContentError', () => {
    const cards = subEqChoices(23, 5, 3, createRng(1));
    expect(cards).toHaveLength(3);
    expect(cards).toContainEqual({ a: 23, b: 5, op: '-' });
    expect(cards).toContainEqual({ a: 23, b: 5, op: '+' });
    // a 30·b 1: 후보 (29,1)(30,2)만 남는다(31·0은 범위 밖) → 4장은 못 만든다
    expect(() => subEqChoices(30, 1, 5, createRng(1))).toThrow(ContentError);
    expect(subEqChoices(30, 1, 4, createRng(1))).toHaveLength(4);
  });
});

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

describe('4권 groups 생성기(인라인 단계)', () => {
  const space = (s: (typeof b4Inline)[keyof typeof b4Inline]) => enumerateSpace(s.activity, s.generator);
  test('enumerateSpace 개수: make-groups 15, skip-count 10(k ∈ {2,5,10}), build-groups 16, times-of 15', () => {
    expect(space(b4Inline.s1)).toHaveLength(15);
    expect(space(b4Inline.s2)).toHaveLength(10);
    expect(space(b4Inline.s3)).toHaveLength(16);
    expect(space(b4Inline.s4)).toHaveLength(15);
    for (const s of Object.values(b4Inline)) {
      for (const p of space(s)) {
        if (p.kind !== 'groups') throw new Error('kind');
        expect(p.n).toBe(p.k * p.m);
      }
    }
  });
  test('내용 JSON의 4권 1·4단계 생성기 값은 인라인 값(M8 계획 §1.1)과 같다', () => {
    expect(steps.b4s1.generator).toEqual(b4Inline.s1.generator);
    expect(steps.b4s2.generator).toEqual(b4Inline.s2.generator);
    expect(steps.b4s4.generator).toEqual(b4Inline.s4.generator);
    expect(steps.b4s1.activity).toBe('make-groups');
    expect(steps.b4s2.activity).toBe('skip-count');
    expect(steps.b4s4.activity).toBe('times-of');
  });
  test('내용 JSON의 4권 5단계(그림을 식으로 ×)는 계획 §1.1 값: op "x", a·b 2..5, 곱 4..30, 공간 16개, 곱 키 equation:{a}x{b}', () => {
    expect(steps.b4s5.activity).toBe('to-equation');
    expect(steps.b4s5.generator).toEqual({ op: 'x', a: [2, 5], b: [2, 5], sum: [4, 30], noRepeatLast: 5, eqChoices: { count: 3 }, choices: { count: 3, distractors: [-2, -1, 1, 2] } });
    const ps = enumerateSpace(steps.b4s5.activity, steps.b4s5.generator);
    expect(ps).toHaveLength(16);
    expect(ps.every((p) => p.kind === 'equation' && p.op === 'x' && p.sum === p.a * p.b && problemKey(p) === `equation:${p.a}x${p.b}`)).toBe(true);
  });
  test('skip-count는 k가 2·5·10뿐이고 10씩은 m ≤ 3', () => {
    const ps = space(b4Inline.s2).flatMap((p) => (p.kind === 'groups' ? [p] : []));
    expect(new Set(ps.map((p) => p.k))).toEqual(new Set([2, 5, 10]));
    expect(ps.filter((p) => p.k === 10).map((p) => p.m).sort()).toEqual([2, 3]);
    expect(ps.every((p) => p.n <= 30)).toBe(true);
  });
  test('answer "m" 카드는 1..9, "n" 카드는 0..30, 정답 1장', () => {
    for (const s of [b4Inline.s1, b4Inline.s4, b4Inline.s2, b4Inline.s3]) {
      const gen = createGenerator(s, createRng(5));
      for (let i = 0; i < 300; i++) {
        const p = gen.next();
        if (p.kind !== 'groups') throw new Error('kind');
        const want = (s.generator as { answer: 'm' | 'n' }).answer === 'm' ? p.m : p.n;
        expect(p.answer).toBe(want);
        const [lo, hi] = (s.generator as { answer: 'm' | 'n' }).answer === 'm' ? [1, 9] : [0, 30];
        expect(p.choices.every((c) => c >= lo && c <= hi)).toBe(true);
        expect(p.choices.filter((c) => c === p.answer)).toHaveLength(1);
        expect(new Set(p.choices).size).toBe(p.choices.length);
      }
    }
  });
  test('choicesUnit k: skip-count 5씩 4묶음(20) 오답은 10·15·25·30 중에서(분포 [-2,-1,1,2]×k, 검토 결정 M8-2)', () => {
    const one = { ...b4Inline.s2, generator: { ...b4Inline.s2.generator, k: [5, 5], m: [4, 4], noRepeatLast: 0 } as never };
    const gen = createGenerator(one, createRng(2));
    const wrongs = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const p = gen.next();
      if (p.kind !== 'groups') throw new Error('kind');
      expect(p.answer).toBe(20);
      for (const c of p.choices) if (c !== 20) wrongs.add(c);
    }
    expect([...wrongs].sort((a, b) => a - b)).toEqual([10, 15, 25, 30]);
  });
  test('choicesUnit k: skip-count 10씩 3묶음(30)에도 오답 10·20이 나온다(M8-2)', () => {
    const one = { ...b4Inline.s2, generator: { ...b4Inline.s2.generator, k: [10, 10], m: [3, 3], noRepeatLast: 0 } as never };
    const gen = createGenerator(one, createRng(3));
    const wrongs = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const p = gen.next();
      if (p.kind !== 'groups') throw new Error('kind');
      expect(p.answer).toBe(30);
      expect(p.choices).toContain(30);
      for (const c of p.choices) if (c !== 30) wrongs.add(c);
    }
    expect(wrongs).toEqual(new Set([10, 20]));
  });
  test('choicesUnit가 없으면 오답은 정답 ±1, 2 곁이다(2씩 3묶음, answer n)', () => {
    const one = { ...b4Inline.s3, generator: { ...b4Inline.s3.generator, k: [2, 2], m: [3, 3], noRepeatLast: 0 } as never };
    const p = createGenerator(one, createRng(2)).next();
    if (p.kind !== 'groups') throw new Error('kind');
    for (const c of p.choices) expect([4, 5, 6, 7, 8]).toContain(c);
  });
});
