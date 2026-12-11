import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import type { ToEquationState } from '../../../src/logic/activities/toEquation.js';
import type { StepDef } from '../../../src/content/types.js';
import { buildProblem, createGenerator, enumerateSpace } from '../../../src/logic/generators/index.js';
import type { EquationGen } from '../../../src/logic/generators/types.js';
import { readNumber } from '../../../src/logic/korean.js';
import { GROUP_WORDS } from '../../../src/logic/activities/plateCore.js';
import { timesScene } from '../../../src/logic/activities/equationLayout.js';
import { judgeAnswer, problemKey, type Problem } from '../../../src/logic/problem.js';
import { createRng } from '../../../src/logic/rng.js';

// 그림을 식으로 곱하기(op 'x', math.b4.s5): 접시 m개에 점 k개. "□개씩 □묶음" 두 줄 카드(M8.1 §1.3)로 묻고 맞히면 곱을 묻는다. 2권 4단계(toEquation.test.ts)·3권 4단계(toEquationSub.test.ts) 경로는 그 파일들이 그대로 지킨다.
const def = activities['to-equation'];
if (def === undefined) throw new Error('to-equation이 등록되지 않았다');
const gen: EquationGen = { op: 'x', a: [2, 5], b: [2, 5], sum: [4, 30], noRepeatLast: 5, choices: { count: 3, distractors: [-2, -1, 1, 2] } };
const step5: StepDef = { id: 'math.b4.s5', title: '그림을 식으로', activity: 'to-equation', mastery: { requiredCleanSolves: 3, parentConfirm: false }, generator: gen, lines: {} };

const timesOf = (a: number, b: number): Problem => ({
  kind: 'equation',
  op: 'x',
  a,
  b,
  sum: a * b,
  eqChoices: [],
  eachChoices: [2, 3, 4, 5],
  groupChoices: [2, 3, 4, 5],
  choices: [a * b - 1, a * b, a * b + 1],
});
const init = (a = 4, b = 3) => def.init(timesOf(a, b), { interaction: 'drag' }) as ToEquationState;
const run = (s: ToEquationState, ...as: Action[]) => as.reduce((st, x) => def.reduce(st, x) as ToEquationState, s);
const consumed = (s: ToEquationState) => run(s, { t: 'effectsConsumed' });
const vars = (a: number, b: number) => ({ a, b, sum: a * b });
const eqAnswer = (a: number, b: number, op?: '+' | '-' | 'x'): Action => ({ t: 'answer', value: op === undefined ? { a, b } : { a, b, op } });
const sumAnswer = (n: number): Action => ({ t: 'answer', value: n });
const countOf = (e: Effect[]) => e.find((x) => x.t === 'countTogether') as Extract<Effect, { t: 'countTogether' }>;
const textsOf = (s: ToEquationState) => Object.fromEntries((def.scene!(s) as NonNullable<ReturnType<NonNullable<typeof def.scene>>>).texts.map((x) => [x.id, x.text]));

describe('문제 키·판정 (op 셋)', () => {
  test('4×3: {a:4,b:3,op:"x"}만 참, {a:4,b:3}·op "+"·op "-"·바꾼 3×4는 거짓, 키 equation:4x3', () => {
    const p = timesOf(4, 3);
    expect(judgeAnswer(p, { a: 4, b: 3, op: 'x' })).toBe(true);
    expect(judgeAnswer(p, { a: 4, b: 3 })).toBe(false);
    expect(judgeAnswer(p, { a: 4, b: 3, op: '+' })).toBe(false);
    expect(judgeAnswer(p, { a: 4, b: 3, op: '-' })).toBe(false);
    expect(judgeAnswer(p, { a: 3, b: 4, op: 'x' })).toBe(false);
    expect(judgeAnswer(p, 12)).toBe(true);
    expect(judgeAnswer(p, 11)).toBe(false);
    expect(problemKey(p)).toBe('equation:4x3');
  });
  test('2권 17+8·3권 23−5 판정·키는 그대로', () => {
    const add: Problem = { kind: 'equation', a: 17, b: 8, sum: 25, eqChoices: [], choices: [] };
    const sub: Problem = { kind: 'equation', op: '-', a: 23, b: 5, sum: 18, eqChoices: [], choices: [] };
    expect(problemKey(add)).toBe('equation:17+8');
    expect(problemKey(sub)).toBe('equation:23-5');
    expect(judgeAnswer(add, { a: 17, b: 8 })).toBe(true);
    expect(judgeAnswer(add, { a: 17, b: 8, op: '+' })).toBe(true);
    expect(judgeAnswer(add, { a: 17, b: 8, op: 'x' })).toBe(false);
    expect(judgeAnswer(sub, { a: 23, b: 5, op: '-' })).toBe(true);
    expect(judgeAnswer(sub, { a: 23, b: 5 })).toBe(false);
    expect(judgeAnswer(sub, { a: 23, b: 5, op: 'x' })).toBe(false);
  });
});

describe('생성기 (op "x")', () => {
  test('b4.s5 문제: eachChoices = groupChoices = a·b 범위의 정수 전부 [2,3,4,5], eqChoices는 [], 키 equation:{a}x{b}(M8.1 §1.3)', () => {
    const rng = createRng(5);
    for (const seed of enumerateSpace('to-equation', gen)) {
      const p = buildProblem(step5, seed, rng);
      if (p.kind !== 'equation') throw new Error('kind');
      expect(p.eachChoices).toEqual([2, 3, 4, 5]);
      expect(p.groupChoices).toEqual([2, 3, 4, 5]);
      expect(p.eqChoices).toEqual([]);
      expect(problemKey(p)).toBe(`equation:${p.a}x${p.b}`);
      expect(p.choices).toContain(p.sum);
    }
  });
  test('줄 카드는 a 범위·b 범위를 따로 따른다: a [3,4]·b [2,5]면 개씩 [3,4], 묶음 [2,3,4,5]', () => {
    const g2: EquationGen = { ...gen, a: [3, 4] };
    const p = buildProblem({ ...step5, generator: g2 }, enumerateSpace('to-equation', g2)[0]!, createRng(1));
    if (p.kind !== 'equation') throw new Error('kind');
    expect(p.eachChoices).toEqual([3, 4]);
    expect(p.groupChoices).toEqual([2, 3, 4, 5]);
  });
  test('문제 공간은 2..5 × 2..5의 16개, 모두 a·b = sum이고 키가 equation:{a}x{b}', () => {
    const space = enumerateSpace('to-equation', gen);
    expect(space).toHaveLength(16);
    for (const p of space) {
      if (p.kind !== 'equation') throw new Error('kind');
      expect(p.op).toBe('x');
      expect(p.sum).toBe(p.a * p.b);
      expect(problemKey(p)).toBe(`equation:${p.a}x${p.b}`);
    }
  });
  test('sum 범위가 곱을 거른다: sum [4, 12]면 곱 12 이하만', () => {
    const space = enumerateSpace('to-equation', { ...gen, sum: [4, 12] });
    expect(space.every((p) => p.kind === 'equation' && p.sum <= 12)).toBe(true);
    expect(space.length).toBeLessThan(16);
  });
});

describe('init (op "x")', () => {
  test('4×3: 점 12개가 p{i}u{j} id로 모두 고정·칸 없음·자리가 서로 다르다, 칸은 접시 3 + 합 1', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(ps).toHaveLength(12);
    expect(ps.every((p) => p.fixed && p.slot === null && p.kind === 'unit')).toBe(true);
    expect(ps.map((p) => p.id)).toEqual(Array.from({ length: 12 }, (_, i) => `p${Math.floor(i / 4)}u${i % 4}`));
    expect(new Set(ps.map((p) => `${p.home.x},${p.home.y}`)).size).toBe(12);
    expect(def.slots(s)).toEqual([]);
    expect(def.scene!(s)!.boxes).toHaveLength(4);
  });
  test('introPicture 다음 askEquation, 처음부터 ask, 식 카드를 묻는다', () => {
    const s = init();
    expect(s.phase).toBe('ask');
    expect(s.askStage).toBe('equation');
    expect(s.effects).toEqual([
      { t: 'say', line: 'introPicture', vars: vars(4, 3) },
      { t: 'say', line: 'askEquation', vars: vars(4, 3) },
    ]);
  });
  test('범위를 벗어나면 오류: a 1, b 1, 곱 30 초과, 묶음 수가 묶음 낱말(다섯) 초과', () => {
    expect(() => def.init(timesOf(1, 3), { interaction: 'drag' })).toThrow(/범위/);
    expect(() => def.init(timesOf(3, 1), { interaction: 'drag' })).toThrow(/범위/);
    expect(() => def.init(timesOf(6, 6), { interaction: 'drag' })).toThrow(/범위/);
    expect(() => def.init(timesOf(2, 6), { interaction: 'drag' })).toThrow(/범위/);
  });
});

describe('식 단계 (op "x")', () => {
  test('정답 → readTimes {a:4,b:3} 다음 ask, 합 단계', () => {
    const s = run(consumed(init()), eqAnswer(4, 3, 'x'));
    expect(s.askStage).toBe('sum');
    expect(s.phase).toBe('ask');
    expect(s.helpUsed).toBe(false);
    expect(s.effects).toEqual([
      { t: 'say', line: 'readTimes', vars: { a: 4, b: 3 } },
      { t: 'say', line: 'ask', vars: vars(4, 3) },
    ]);
  });
  test('op 없는 {4,3}, op "+", op "-", 3×4, 4×4는 오답이다', () => {
    for (const a of [eqAnswer(4, 3), eqAnswer(4, 3, '+'), eqAnswer(4, 3, '-'), eqAnswer(3, 4, 'x'), eqAnswer(4, 4, 'x')]) {
      const s = run(consumed(init()), a);
      expect(s.phase).toBe('helping');
      expect(s.helpUsed).toBe(true);
    }
  });
  test('두 수를 바꿔 고름(4개씩 3묶음에 3개씩 4묶음): 오답, help 다음 첫 접시 점을 하나…넷 세고 쉰 뒤 접시를 한 묶음…세 묶음(접시마다 쉼)', () => {
    const s = run(consumed(init()), eqAnswer(3, 4, 'x'));
    expect(s.phase).toBe('helping');
    expect(s.effects[0]).toEqual({ t: 'say', line: 'help', vars: vars(4, 3) });
    expect(s.effects.filter((e) => e.t === 'countTogether')).toHaveLength(1);
    const c = countOf(s.effects);
    expect(c.spoken).toEqual(['하나', '둘', '셋', '넷', '한 묶음', '두 묶음', '세 묶음']);
    expect(c.highlight).toEqual(['p0u0', 'p0u1', 'p0u2', 'p0u3', 'p0u', 'p1u', 'p2u']);
    expect(c.groupStarts).toEqual([4, 5, 6]);
  });
  test('개씩만 틀림(5개씩 3묶음): 첫 접시 점만 하나…넷, 쉼 없음', () => {
    const c = countOf(run(consumed(init()), eqAnswer(5, 3, 'x')).effects);
    expect(c.spoken).toEqual(['하나', '둘', '셋', '넷']);
    expect(c.highlight).toEqual(['p0u0', 'p0u1', 'p0u2', 'p0u3']);
    expect(c.groupStarts).toEqual([]);
  });
  test('묶음만 틀림(4개씩 5묶음): 접시를 GROUP_WORDS 앞 m개로 센다, 강조는 접시 칸 p{i}u, 접시마다 쉼', () => {
    const c = countOf(run(consumed(init()), eqAnswer(4, 5, 'x')).effects);
    expect(c.spoken).toEqual(GROUP_WORDS.slice(0, 3));
    expect(c.highlight).toEqual(['p0u', 'p1u', 'p2u']);
    expect(c.groupStarts).toEqual([1, 2]);
    const c5 = countOf(run(consumed(init(2, 5)), eqAnswer(2, 3, 'x')).effects);
    expect(c5.spoken).toEqual([...GROUP_WORDS]);
    expect(c5.highlight).toEqual(['p0u', 'p1u', 'p2u', 'p3u', 'p4u']);
  });
  test('접시 칸 강조 id p{i}u는 그림 칸 p{i}의 접두사(칸 테두리를 켠다)이고 어느 점 id와도 같지 않다(점은 칠하지 않는다)', () => {
    const s = init(4, 3);
    const boxes = timesScene(4, 3, { numbers: false, sum: false }).boxes;
    const ids = new Set(def.pieces(s).map((p) => p.id));
    for (let i = 0; i < 3; i++) {
      const id = `p${i}u`;
      expect(ids.has(id)).toBe(false);
      expect(boxes.filter((b) => b.pieces !== '' && id.startsWith(b.pieces)).map((b) => b.id)).toEqual([`p${i}`]);
    }
  });
  test('두 수는 맞고 op만 다르면(옛 식 카드 모양) 점을 처음부터 누적으로 세고 접시 사이에서 쉰다', () => {
    const c = countOf(run(consumed(init()), eqAnswer(4, 3)).effects);
    expect(c.spoken).toEqual(Array.from({ length: 12 }, (_, i) => readNumber(i + 1, 'native')));
    expect(c.highlight).toEqual(def.pieces(init()).map((p) => p.id));
    expect(c.groupStarts).toEqual([4, 8]);
  });
  test('helpDone → 식을 다시 묻는다, 맞혀도 clean:false', () => {
    const w = run(consumed(init()), eqAnswer(3, 4, 'x'), { t: 'effectsConsumed' }, { t: 'helpDone' });
    expect(w.phase).toBe('ask');
    expect(w.effects).toEqual([{ t: 'say', line: 'askEquation', vars: vars(4, 3) }]);
    const done = run(consumed(w), eqAnswer(4, 3, 'x'), { t: 'effectsConsumed' }, sumAnswer(12), { t: 'effectsConsumed' });
    expect(done.result).toEqual({ correct: true, clean: false });
  });
});

describe('합 단계 (op "x")', () => {
  const atSum = () => consumed(run(consumed(init()), eqAnswer(4, 3, 'x')));
  test('12 정답 → feedback, clean:true, showEquation {a:4,b:3,sum:12,r3:1,r4:0,r5:0}', () => {
    const s = run(atSum(), sumAnswer(12));
    expect(s.phase).toBe('feedback');
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: { a: 4, b: 3, sum: 12, r3: 1, r4: 0, r5: 0 } }]);
  });
  test('r3·r4·r5는 m이 3·4·5 이상일 때 1', () => {
    const vs = (a: number, b: number) => (run(consumed(run(consumed(init(a, b)), eqAnswer(a, b, 'x'))), sumAnswer(a * b)).effects[0] as { vars: Record<string, number> }).vars;
    expect(vs(3, 2)).toMatchObject({ r3: 0, r4: 0, r5: 0 });
    expect(vs(3, 4)).toMatchObject({ r3: 1, r4: 1, r5: 0 });
    expect(vs(3, 5)).toMatchObject({ r3: 1, r4: 1, r5: 1 });
  });
  test('합 오답 → 낱개를 하나씩 누적으로 세고 접시 사이에서 쉰다, helpDone → ask', () => {
    const s = run(atSum(), sumAnswer(11));
    expect(s.phase).toBe('helping');
    expect(s.effects[0]).toEqual({ t: 'say', line: 'help', vars: vars(4, 3) });
    const c = countOf(s.effects);
    expect(c.spoken).toHaveLength(12);
    expect(c.groupStarts).toEqual([4, 8]);
    const back = run(s, { t: 'effectsConsumed' }, { t: 'helpDone' });
    expect(back.effects).toEqual([{ t: 'say', line: 'ask', vars: vars(4, 3) }]);
  });
  test('식 답은 무시한다', () => {
    const s = atSum();
    expect(def.reduce(s, eqAnswer(4, 3, 'x'))).toBe(s);
  });
});

describe('scene (op "x")', () => {
  test('처음엔 = · ?, 식을 맞히면 칸 아래 "4 × 3", 합을 맞히면 ? 자리에 12', () => {
    expect(textsOf(init())).toEqual({ equals: '=', answer: '?' });
    const atSum = run(consumed(init()), eqAnswer(4, 3, 'x'));
    expect(textsOf(atSum)).toEqual({ equals: '=', answer: '?', label: '4 \u00d7 3' });
    const solved = run(consumed(atSum), sumAnswer(12));
    expect(textsOf(solved)).toEqual({ equals: '=', answer: '12', label: '4 \u00d7 3' });
  });
  test('식이 틀리면 숫자는 나타나지 않는다', () => {
    expect(textsOf(run(consumed(init()), eqAnswer(5, 3, 'x')))).toEqual({ equals: '=', answer: '?' });
  });
});

describe('lineVars (op "x")', () => {
  test('introPicture·askEquation·readTimes·ask·equation·help, 식 줄만 r3·r4·r5를 가진다', () => {
    const lv = def.lineVars(timesOf(4, 3), { explain: false });
    expect(lv.map((e) => e.line)).toEqual(['introPicture', 'askEquation', 'readTimes', 'ask', 'equation', 'help']);
    expect(lv.find((e) => e.line === 'equation')?.vars).toEqual({ a: 4, b: 3, sum: 12, r3: 1, r4: 0, r5: 0 });
    expect(lv.find((e) => e.line === 'readTimes')?.vars).toEqual({ a: 4, b: 3 });
    expect(lv.find((e) => e.line === 'ask')?.vars).toEqual(vars(4, 3));
  });
  test('덧셈·뺄셈 문제의 줄 목록은 readTimes 없이 그대로다', () => {
    const add: Problem = { kind: 'equation', a: 17, b: 8, sum: 25, eqChoices: [], choices: [] };
    const sub: Problem = { kind: 'equation', op: '-', a: 23, b: 5, sum: 18, eqChoices: [], choices: [] };
    for (const p of [add, sub]) expect(def.lineVars(p, { explain: false }).map((e) => e.line)).toEqual(['introPicture', 'askEquation', 'ask', 'equation', 'help']);
    expect(def.lineVars(sub, { explain: false }).find((e) => e.line === 'equation')?.vars).toEqual({ a: 23, b: 5, sum: 18 });
  });
});

describe('생성기가 만드는 모든 곱하기 문제', () => {
  test('init → 점 수는 곱과 같고, 두 줄 카드 정답 경로가 끝까지 간다(조합 중 정답 1개)', () => {
    const g = createGenerator(step5, createRng(11));
    const seen = new Set<string>();
    for (let i = 0; i < 160; i++) {
      const p = g.next();
      if (p.kind !== 'equation') throw new Error('kind');
      seen.add(problemKey(p));
      expect(p.eqChoices).toEqual([]);
      // 두 줄 카드의 조합 중 정답은 하나다
      const pairs = (p.eachChoices ?? []).flatMap((a) => (p.groupChoices ?? []).map((b) => ({ a, b, op: 'x' as const })));
      expect(pairs.filter((c) => judgeAnswer(p, c))).toHaveLength(1);
      const s = def.init(p, { interaction: 'drag' }) as ToEquationState;
      expect(def.pieces(s)).toHaveLength(p.sum);
      const done = run(consumed(run(consumed(s), eqAnswer(p.a, p.b, 'x'))), sumAnswer(p.sum), { t: 'effectsConsumed' });
      expect(done.phase).toBe('done');
      expect(done.result).toEqual({ correct: true, clean: true });
    }
    expect(seen.size).toBe(16);
  });
});
