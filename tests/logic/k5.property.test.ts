// K5: 단계당 10,000문제 — 규칙 준수, 정답 선택지 정확히 1개, 판정 100%.
// 오라클 checkProblem은 생성기의 필터를 쓰지 않고 이 파일 안에서 따로 쓴다.
import { describe, expect, test } from 'vitest';
import type { StepDef } from '../../src/content/types.js';
import type {
  AddGen,
  BundleGen,
  CountGen,
  EquationGen,
  FillGen,
  GroupsGen,
  PlaceValueGen,
  SubGen,
} from '../../src/logic/generators/types.js';
import { createGenerator } from '../../src/logic/generators/index.js';
import { judgeAnswer, problemKey, type Answer, type Problem } from '../../src/logic/problem.js';
import { createRng } from '../../src/logic/rng.js';
import { loadContentFile } from '../../src/content/loader.js';
import { ALL_STEPS as REAL_STEPS, b3Inline, b4Inline } from '../fixtures/steps.js';

// npm run content:check는 검사할 내용 파일을 K5_CONTENT_FILE로 넘긴다. 없으면 content/math.json.
const K5_FILE = process.env['K5_CONTENT_FILE'];
const CONTENT_STEPS: StepDef[] = K5_FILE === undefined ? REAL_STEPS : loadContentFile(K5_FILE).books.flatMap((b) => b.steps);
// 3권 단계가 내용 파일에 들어오기 전에도 새 문제 종류를 검사하도록, 아직 내용에 없는 3권 값은 인라인 단계로 채운다.
// 4권도 같다(내용에 단계가 들어오면 그쪽을 검사한다).
const ALL_STEPS: StepDef[] = [...CONTENT_STEPS, ...[...Object.values(b3Inline), ...Object.values(b4Inline)].filter((s) => !CONTENT_STEPS.some((c) => c.id === s.id))];

const N = 10_000;
const failures: string[] = [];
/** 오라클용 가벼운 단언: 실패는 모아서 마지막에 expect로 한 번에 확인한다(10,000문제 × 수십 단언의 속도). */
const ok = (cond: boolean, msg: string): void => {
  if (!cond && failures.length < 20) failures.push(msg);
};
const same = (a: unknown, b: unknown, msg: string): void => ok(a === b, `${msg}: ${String(a)} !== ${String(b)}`);
type R = [number, number];
const inR = (x: number, r: R): boolean => Number.isInteger(x) && x >= r[0] && x <= r[1];

/** 선택지 한 줄: 모두 정수·서로 다름·범위 안·개수 일치·정답 정확히 1개, 정답만 true로 판정. */
function checkChoices(p: Problem, choices: number[], answer: number, range: R, count: number, ans: (x: number) => Answer): void {
  same(choices.length, count, 'count');
  same(new Set(choices).size, choices.length, 'distinct');
  for (const c of choices) ok(inR(c, range), `range ${c}`);
  same(choices.filter((c) => c === answer).length, 1, 'answer once');
  for (const c of choices) same(judgeAnswer(p, ans(c)), c === answer, `judge ${c}`);
}

function checkProblem(step: StepDef, p: Problem): void {
  const g = step.generator;
  const full: R = [0, 30];
  switch (step.activity) {
    case 'count-objects': {
      const cfg = g as CountGen;
      if (p.kind === 'count') {
        ok(inR(p.n, cfg.n), "inR(p.n, cfg.n)");
        checkChoices(p, p.choices, p.n, full, cfg.choices.count, (x) => x);
      } else {
        same(p.kind, 'compare', "p.kind");
        if (p.kind !== 'compare' || cfg.compare === undefined) throw new Error('compare');
        ok(inR(p.left, cfg.compare.left), "inR(p.left, cfg.compare.left)");
        ok(inR(p.right, cfg.compare.right), "inR(p.right, cfg.compare.right)");
        ok((p.left) !== (p.right), "p.left");
        const big = p.left > p.right ? 'left' : 'right';
        const small = big === 'left' ? 'right' : 'left';
        ok(judgeAnswer(p, big), "judgeAnswer(p, big)");
        ok(!(judgeAnswer(p, small)), "judgeAnswer(p, small)");
      }
      return;
    }
    case 'ten-frame-fill': {
      const cfg = g as FillGen;
      if (p.kind !== 'fill') throw new Error('kind');
      ok(inR(p.a, cfg.a), "inR(p.a, cfg.a)");
      same(p.a + p.answer, 10, "p.a + p.answer");
      checkChoices(p, p.choices, 10 - p.a, full, cfg.choices.count, (x) => x);
      return;
    }
    case 'bundle-ten': {
      const cfg = g as BundleGen;
      if (p.kind !== 'bundle') throw new Error('kind');
      ok(inR(p.n, cfg.n), "inR(p.n, cfg.n)");
      same(p.tens * 10 + p.ones, p.n, "p.tens * 10 + p.ones");
      ok((p.ones) <= (9), "p.ones");
      checkPlaces(p, p.tensChoices, p.onesChoices, p.n, cfg.placeChoices.tens.count, cfg.placeChoices.ones.count);
      return;
    }
    case 'place-value-build': {
      const cfg = g as PlaceValueGen;
      if (p.kind === 'build') {
        ok(inR(p.n, cfg.n), "inR(p.n, cfg.n)");
        ok(judgeAnswer(p, { built: { rods: Math.floor(p.n / 10), ones: p.n % 10 } }), "judgeAnswer(p, { built: { rods: Math.flo");
        if (p.n >= 10) ok(!(judgeAnswer(p, { built: { rods: Math.floor(p.n / 10) - 1, ones: (p.n % 10) + 10 } })), "judgeAnswer(p, { built: { rods: Math.flo");
      } else {
        if (p.kind !== 'picture') throw new Error('kind');
        ok(inR(p.n, cfg.n), "inR(p.n, cfg.n)");
        checkChoices(p, p.choices, p.n, full, cfg.choices.count, (x) => x);
      }
      return;
    }
    case 'combine':
    case 'ten-frame-add':
    case 'cross-ten': {
      const cfg = g as AddGen;
      if (p.kind !== 'add') throw new Error('kind');
      ok(inR(p.a, cfg.a), "inR(p.a, cfg.a)");
      ok(inR(p.b, cfg.b), "inR(p.b, cfg.b)");
      ok(inR(p.sum, cfg.sum), "inR(p.sum, cfg.sum)");
      same(p.a + p.b, p.sum, "p.a + p.b");
      if (cfg.mustCrossTen === true) ok(((p.a % 10) + p.b) >= (10), "(p.a % 10) + p.b");
      if (cfg.noCrossTen === true) ok(((p.a % 10) + p.b) <= (9), "(p.a % 10) + p.b");
      checkChoices(p, p.choices, p.sum, full, cfg.choices.count, (x) => x);
      if (cfg.placeChoices !== undefined) {
        if (p.tensChoices === undefined || p.onesChoices === undefined) throw new Error('place choices');
        checkPlaces(p, p.tensChoices, p.onesChoices, p.sum, cfg.placeChoices.tens.count, cfg.placeChoices.ones.count);
      } else {
        expect(p.tensChoices).toBeUndefined();
        expect(p.onesChoices).toBeUndefined();
      }
      return;
    }
    case 'take-away':
    case 'ten-frame-take':
    case 'break-ten': {
      const cfg = g as SubGen;
      if (p.kind !== 'sub') throw new Error('kind');
      ok(inR(p.a, cfg.a), 'inR(p.a, cfg.a)');
      ok(inR(p.b, cfg.b), 'inR(p.b, cfg.b)');
      ok(inR(p.diff, cfg.diff), 'inR(p.diff, cfg.diff)');
      same(p.a - p.b, p.diff, 'p.a - p.b');
      ok(p.diff >= 1 && p.b >= 1, '차는 1 이상, 0을 빼지 않는다');
      if (cfg.mustBorrow === true) ok(p.a % 10 < p.b, 'mustBorrow');
      if (cfg.noBorrow === true) ok(p.a % 10 >= p.b, 'noBorrow');
      checkChoices(p, p.choices, p.diff, full, cfg.choices.count, (x) => x);
      if (cfg.placeChoices !== undefined) {
        if (p.tensChoices === undefined || p.onesChoices === undefined) throw new Error('place choices');
        checkPlaces(p, p.tensChoices, p.onesChoices, p.diff, cfg.placeChoices.tens.count, cfg.placeChoices.ones.count);
      } else {
        expect(p.tensChoices).toBeUndefined();
        expect(p.onesChoices).toBeUndefined();
      }
      return;
    }
    case 'make-groups':
    case 'skip-count':
    case 'build-groups':
    case 'times-of': {
      const cfg = g as GroupsGen;
      if (p.kind !== 'groups') throw new Error('kind');
      ok(inR(p.k, cfg.k), 'inR(p.k, cfg.k)');
      ok(inR(p.m, cfg.m), 'inR(p.m, cfg.m)');
      ok(inR(p.n, cfg.n), 'inR(p.n, cfg.n)');
      same(p.k * p.m, p.n, 'p.k * p.m');
      ok(p.n <= 30 && p.k >= 2 && p.m >= 2, '곱 30 이하, 0과 1을 곱하지 않는다');
      if (cfg.kIn !== undefined) ok(cfg.kIn.includes(p.k), 'kIn');
      if (step.activity === 'skip-count' && p.k === 10) ok(p.m <= 3, '10씩은 m ≤ 3');
      same(p.answer, cfg.answer === 'm' ? p.m : p.n, 'answer');
      // 뛰어 세기(choicesUnit 'k'): 카드는 모두 k의 배수이고 0이 없다(범위 [k, 30])
      const range: R = cfg.answer === 'm' ? [1, 9] : cfg.choicesUnit === 'k' ? [p.k, 30] : full;
      checkChoices(p, p.choices, p.answer, range, cfg.choices.count, (x) => x);
      if (cfg.choicesUnit === 'k') for (const c of p.choices) ok(c % p.k === 0, `카드 ${c}는 ${p.k}의 배수`);
      // 접시 답: m개 접시가 모두 k개일 때만 맞다
      same(judgeAnswer(p, { plates: Array.from({ length: p.m }, () => p.k) }), true, 'plates ok');
      same(judgeAnswer(p, { plates: Array.from({ length: p.k }, () => p.m) }), p.k === p.m, 'k·m을 바꾼 접시');
      same(judgeAnswer(p, { plates: Array.from({ length: p.m + 1 }, () => p.k) }), false, '접시 하나 더');
      return;
    }
    case 'to-equation': {
      const cfg = g as EquationGen;
      if (p.kind !== 'equation') throw new Error('kind');
      if (cfg.op === 'x') {
        // 곱하기 식(math.b4.s5): sum은 곱 a·b. 카드는 모두 op 'x', 정답 1장, 나머지는 수 하나가 1 다른 곱셈(인수 2..9, 곱 ≤ 30), 바꾼 "b × a"는 없다.
        ok(p.op === 'x', 'op');
        ok(inR(p.a, cfg.a), 'inR(p.a, cfg.a)');
        ok(inR(p.b, cfg.b), 'inR(p.b, cfg.b)');
        ok(inR(p.sum, cfg.sum), 'inR(p.sum, cfg.sum)');
        same(p.a * p.b, p.sum, 'p.a * p.b');
        ok(p.sum <= 30 && p.a >= 2 && p.b >= 2, '곱 30 이하, 0과 1을 곱하지 않는다');
        checkChoices(p, p.choices, p.sum, full, cfg.choices.count, (x) => x);
        expect(p.eqChoices).toHaveLength(cfg.eqChoices.count);
        same(new Set(p.eqChoices.map((e) => `${e.a}x${e.b}`)).size, p.eqChoices.length, 'eq distinct');
        const isRight = (e: { a: number; b: number; op?: '+' | '-' | 'x' }): boolean => e.a === p.a && e.b === p.b && e.op === 'x';
        same(p.eqChoices.filter(isRight).length, 1, 'eq answer once');
        for (const e of p.eqChoices) {
          same(e.op, 'x', 'card op');
          ok(inR(e.a, [2, 9]) && inR(e.b, [2, 9]) && e.a * e.b <= 30, `card range ${e.a}x${e.b}`);
          ok(!(e.a === p.b && e.b === p.a && p.a !== p.b), '바꾼 곱셈 카드는 내지 않는다');
          same(judgeAnswer(p, { a: e.a, b: e.b, op: 'x' }), isRight(e), 'judge eq');
          same(judgeAnswer(p, { a: e.a, b: e.b }), false, 'op 없는 답은 곱하기 문제에서 틀리다');
          same(judgeAnswer(p, { a: e.a, b: e.b, op: '+' }), false, "op '+' 답은 곱하기 문제에서 틀리다");
          same(judgeAnswer(p, { a: e.a, b: e.b, op: '-' }), false, "op '-' 답은 곱하기 문제에서 틀리다");
          if (!isRight(e)) same(Math.abs(e.a - p.a) + Math.abs(e.b - p.b), 1, 'one step off');
        }
        return;
      }
      if (cfg.op === '-') {
        // 빼기 식: sum은 식의 값(차). 카드: 정답 1장, op '+' 카드("a + b") 1장, 나머지는 한 칸 다른 뺄셈(b ≥ 1, 차 ≥ 1, a ≤ 30).
        ok(p.op === '-', 'op');
        ok(inR(p.a, cfg.a), 'inR(p.a, cfg.a)');
        ok(inR(p.b, cfg.b), 'inR(p.b, cfg.b)');
        ok(inR(p.sum, cfg.sum), 'inR(p.sum, cfg.sum)');
        same(p.a - p.b, p.sum, 'p.a - p.b');
        ok(p.sum >= 1 && p.b >= 1, '차는 1 이상, 0을 빼지 않는다');
        checkChoices(p, p.choices, p.sum, full, cfg.choices.count, (x) => x);
        expect(p.eqChoices).toHaveLength(cfg.eqChoices.count);
        same(new Set(p.eqChoices.map((e) => `${e.a}${e.op ?? '+'}${e.b}`)).size, p.eqChoices.length, 'eq distinct');
        const isRight = (e: { a: number; b: number; op?: '+' | '-' | 'x' }): boolean => e.a === p.a && e.b === p.b && e.op === '-';
        same(p.eqChoices.filter(isRight).length, 1, 'eq answer once');
        same(p.eqChoices.filter((e) => e.op === '+').length, 1, "op '+' 카드 1장");
        same(p.eqChoices.filter((e) => e.op === '+' && e.a === p.a && e.b === p.b).length, 1, "'+' 카드는 같은 두 수");
        for (const e of p.eqChoices) {
          ok(e.op === '-' || e.op === '+', 'card op');
          same(judgeAnswer(p, { a: e.a, b: e.b, op: e.op as '+' | '-' | 'x' }), isRight(e), 'judge eq');
          same(judgeAnswer(p, { a: e.a, b: e.b }), false, 'op 없는 답은 빼기 문제에서 틀리다');
          if (e.op === '-') {
            ok(e.b >= 1 && e.a - e.b >= 1 && e.a <= 30, `card range ${e.a}-${e.b}`);
            if (!isRight(e)) same(Math.abs(e.a - p.a) + Math.abs(e.b - p.b), 1, 'one step off');
          }
        }
        return;
      }
      ok(p.op === undefined, '1·2권 식 문제에는 op가 없다');
      ok(inR(p.a, cfg.a), "inR(p.a, cfg.a)");
      ok(inR(p.b, cfg.b), "inR(p.b, cfg.b)");
      ok(inR(p.sum, cfg.sum), "inR(p.sum, cfg.sum)");
      same(p.a + p.b, p.sum, "p.a + p.b");
      checkChoices(p, p.choices, p.sum, full, cfg.choices.count, (x) => x);
      expect(p.eqChoices).toHaveLength(cfg.eqChoices.count);
      same(new Set(p.eqChoices.map((e) => `${e.a}+${e.b}`)).size, p.eqChoices.length, "new Set(p.eqChoices.map((e) => `${e.a}+$");
      expect(p.eqChoices.filter((e) => e.a === p.a && e.b === p.b)).toHaveLength(1);
      for (const e of p.eqChoices) {
        ok(inR(e.a + e.b, full), "inR(e.a + e.b, full)");
        const right = e.a === p.a && e.b === p.b;
        same(judgeAnswer(p, { a: e.a, b: e.b }), right, "judgeAnswer(p, { a: e.a, b: e.b })");
        if (!right) same(Math.abs(e.a - p.a) + Math.abs(e.b - p.b), 1, "Math.abs(e.a - p.a) + Math.abs(e.b - p.b");
      }
      return;
    }
  }
}

function checkPlaces(p: Problem, tensC: number[], onesC: number[], total: number, tc: number, oc: number): void {
  const tens = Math.floor(total / 10);
  const ones = total % 10;
  expect(tensC).toHaveLength(tc);
  expect(onesC).toHaveLength(oc);
  same(new Set(tensC).size, tensC.length, "new Set(tensC).size");
  same(new Set(onesC).size, onesC.length, "new Set(onesC).size");
  for (const t of tensC) ok(inR(t, [0, 3]), "inR(t, [0, 3])");
  for (const o of onesC) ok(inR(o, [0, 9]), "inR(o, [0, 9])");
  expect(tensC.filter((t) => t === tens)).toHaveLength(1);
  expect(onesC.filter((o) => o === ones)).toHaveLength(1);
  // 두 줄 모두 맞아야 정답
  for (const t of tensC) for (const o of onesC) same(judgeAnswer(p, { tens: t, ones: o }), t === tens && o === ones, "judgeAnswer(p, { tens: t, ones: o })");
}

describe('K5: 단계당 10,000문제', () => {
  for (const step of ALL_STEPS) {
    test(`${step.id} (${step.activity})`, () => {
      failures.length = 0;
      const gen = createGenerator(step, createRng(1));
      const window = (step.generator as { noRepeatLast: number }).noRepeatLast;
      const keys: string[] = [];
      const seen = new Set<string>();
      for (let i = 0; i < N; i++) {
        const p = gen.next();
        checkProblem(step, p);
        const key = problemKey(p);
        // 최근 창 안의 반복 금지(이 단계들의 공간은 모두 창보다 크다)
        ok(!keys.slice(-window).includes(key), `반복 ${key}`);
        keys.push(key);
        seen.add(key);
      }
      expect(failures).toEqual([]);
      // 같은 시드는 같은 열
      const again = createGenerator(step, createRng(1));
      const first = createGenerator(step, createRng(1));
      for (let i = 0; i < 50; i++) expect(again.next()).toEqual(first.next());
      // 한 문제에 갇히지 않고 반복 창보다 넓게 돈다
      expect(seen.size).toBeGreaterThan(window + 1);
    });
  }
});

describe('K5: 빼기 식(math.b3.s4) 10,000문제 안에 받아내림 있는 문제와 없는 문제가 모두 있다', () => {
  test('borrow 양쪽', () => {
    const step = ALL_STEPS.find((s) => s.id === 'math.b3.s4') as StepDef;
    const gen = createGenerator(step, createRng(1));
    let borrow = 0;
    let plain = 0;
    for (let i = 0; i < N; i++) {
      const p = gen.next();
      if (p.kind !== 'equation') throw new Error('kind');
      if (p.a % 10 < p.b) borrow++;
      else plain++;
    }
    expect(borrow).toBeGreaterThan(0);
    expect(plain).toBeGreaterThan(0);
  });
});
