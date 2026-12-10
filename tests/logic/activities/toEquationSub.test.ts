import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import type { ToEquationState } from '../../../src/logic/activities/toEquation.js';
import { createGenerator } from '../../../src/logic/generators/index.js';
import { readNumber } from '../../../src/logic/korean.js';
import type { Problem } from '../../../src/logic/problem.js';
import { createRng } from '../../../src/logic/rng.js';
import { steps } from '../../fixtures/steps.js';

// 그림을 식으로 빼기(op '-'): 그림 칸 하나 + 빗금. 2권 4단계 경로는 toEquation.test.ts가 그대로 지킨다.
const def = activities['to-equation'];
if (def === undefined) throw new Error('to-equation이 등록되지 않았다');
const subOf = (a: number, b: number): Problem => ({
  kind: 'equation',
  op: '-',
  a,
  b,
  sum: a - b,
  eqChoices: [{ a, b, op: '-' }, { a, b, op: '+' }, { a: a - 1, b, op: '-' }],
  choices: [a - b - 1, a - b, a - b + 1],
});
const init = (a = 23, b = 5) => def.init(subOf(a, b), { interaction: 'drag' }) as ToEquationState;
const run = (s: ToEquationState, ...as: Action[]) => as.reduce((st, x) => def.reduce(st, x) as ToEquationState, s);
const consumed = (s: ToEquationState) => run(s, { t: 'effectsConsumed' });
const vars = (a: number, b: number) => ({ a, b, sum: a - b });
const native = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => readNumber(from + i, 'native'));
const eqAnswer = (a: number, b: number, op?: '+' | '-'): Action => ({ t: 'answer', value: op === undefined ? { a, b } : { a, b, op } });
const sumAnswer = (n: number): Action => ({ t: 'answer', value: n });
const countOf = (e: Effect[]) => e.find((x) => x.t === 'countTogether') as Extract<Effect, { t: 'countTogether' }>;
const textsOf = (s: ToEquationState) => Object.fromEntries((def.scene!(s) as NonNullable<ReturnType<NonNullable<typeof def.scene>>>).texts.map((x) => [x.id, x.text]));

describe('init (op "-")', () => {
  test('23−5: 막대 1 + 풀린 10개 + 낱개 3 = 14조각, 모두 고정, id는 ar·at·au', () => {
    const ps = def.pieces(init());
    expect(ps).toHaveLength(14);
    expect(ps.every((p) => p.fixed && p.slot === null)).toBe(true);
    expect(ps.filter((p) => p.id.startsWith('ar')).map((p) => p.kind)).toEqual(['rod']);
    expect(ps.filter((p) => p.id.startsWith('at'))).toHaveLength(10);
    expect(ps.filter((p) => p.id.startsWith('au'))).toHaveLength(3);
    expect(new Set(ps.map((p) => `${p.home.x},${p.home.y}`)).size).toBe(ps.length);
    expect(ps.every((p) => p.id.startsWith('a'))).toBe(true);
  });
  test('빗금 조각만 takenAway: 23−5는 at8, at9, au0, au1, au2', () => {
    const ps = def.pieces(init());
    expect(ps.filter((p) => p.takenAway === true).map((p) => p.id)).toEqual(['at8', 'at9', 'au0', 'au1', 'au2']);
    expect(ps.filter((p) => p.takenAway !== true).every((p) => !('takenAway' in p))).toBe(true);
  });
  test('17−3은 낱개의 끝 3개(au4, au5, au6)만 takenAway', () => {
    const ps = def.pieces(init(17, 3));
    expect(ps.filter((p) => p.takenAway === true).map((p) => p.id)).toEqual(['au4', 'au5', 'au6']);
    expect(ps).toHaveLength(8);
  });
  test('시작 효과와 단계는 2권과 같다(introPicture, askEquation), 칸은 하나', () => {
    const s = init();
    expect(s.phase).toBe('ask');
    expect(s.askStage).toBe('equation');
    expect(s.effects).toEqual([
      { t: 'say', line: 'introPicture', vars: vars(23, 5) },
      { t: 'say', line: 'askEquation', vars: vars(23, 5) },
    ]);
    expect(def.slots(s)).toEqual([]);
    expect(def.scene!(s)!.boxes).toHaveLength(2);
  });
  test('범위를 벗어나면 오류: b 0, 차 0, a 31', () => {
    expect(() => def.init(subOf(10, 0), { interaction: 'drag' })).toThrow(/범위/);
    expect(() => def.init(subOf(10, 10), { interaction: 'drag' })).toThrow(/범위/);
    expect(() => def.init(subOf(31, 2), { interaction: 'drag' })).toThrow(/범위/);
  });
});

describe('식 단계 (op "-")', () => {
  test('정답 {23,5,op "-"} → 합(차) 단계', () => {
    const s = run(consumed(init()), eqAnswer(23, 5, '-'));
    expect(s.askStage).toBe('sum');
    expect(s.phase).toBe('ask');
    expect(s.helpUsed).toBe(false);
    expect(s.effects).toEqual([{ t: 'say', line: 'ask', vars: vars(23, 5) }]);
  });
  test('op 없는 {23,5}와 op "+" 카드는 오답이다', () => {
    for (const a of [eqAnswer(23, 5), eqAnswer(23, 5, '+')]) {
      const s = run(consumed(init()), a);
      expect(s.phase).toBe('helping');
      expect(s.helpUsed).toBe(true);
    }
  });
  test('식 오답 → help + a 전체 누적(열, 열하나…스물셋, 14조각) 쉬고 빗금 5개를 하나부터, groupStarts [14]', () => {
    const s = run(consumed(init()), eqAnswer(22, 5, '-'));
    expect(s.phase).toBe('helping');
    expect(s.effects[0]).toEqual({ t: 'say', line: 'help', vars: vars(23, 5) });
    const c = countOf(s.effects);
    expect(c.spoken).toEqual([readNumber(10, 'native'), ...native(11, 23), ...native(1, 5)]);
    expect(c.spoken.slice(0, 2)).toEqual(['열', '열하나']);
    expect(c.spoken[13]).toBe('스물셋');
    expect(c.spoken[14]).toBe('하나');
    expect(c.highlight).toHaveLength(19);
    expect(c.highlight.slice(0, 14)).toEqual(def.pieces(s).map((p) => p.id));
    expect(c.highlight.slice(14)).toEqual(['at8', 'at9', 'au0', 'au1', 'au2']);
    expect(c.groupStarts).toEqual([14]);
  });
  test('받아내림 없는 17−3: 빗금 3개는 낱개 끝, 누적은 열…열일곱', () => {
    const s = run(consumed(init(17, 3)), eqAnswer(17, 3, '+'));
    const c = countOf(s.effects);
    expect(c.spoken).toEqual([readNumber(10, 'native'), ...native(11, 17), ...native(1, 3)]);
    expect(c.highlight.slice(8)).toEqual(['au4', 'au5', 'au6']);
    expect(c.groupStarts).toEqual([8]);
  });
  test('helpDone → 식을 다시 묻는다, 맞혀도 clean:false', () => {
    const w = run(consumed(init()), eqAnswer(22, 5, '-'), { t: 'effectsConsumed' }, { t: 'helpDone' });
    expect(w.phase).toBe('ask');
    expect(w.effects).toEqual([{ t: 'say', line: 'askEquation', vars: vars(23, 5) }]);
    const done = run(consumed(w), eqAnswer(23, 5, '-'), { t: 'effectsConsumed' }, sumAnswer(18), { t: 'effectsConsumed' });
    expect(done.result).toEqual({ correct: true, clean: false });
  });
});

describe('차 단계 (op "-")', () => {
  const atSum = () => consumed(run(consumed(init()), eqAnswer(23, 5, '-')));
  test('18 정답 → feedback, clean:true, 식 보여 주기', () => {
    const s = run(atSum(), sumAnswer(18));
    expect(s.phase).toBe('feedback');
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: vars(23, 5) }]);
  });
  test('차 오답 → 빗금 없는 것만 누적(열…열여덟)', () => {
    const s = run(atSum(), sumAnswer(17));
    expect(s.phase).toBe('helping');
    expect(s.effects[0]).toEqual({ t: 'say', line: 'help', vars: vars(23, 5) });
    const c = countOf(s.effects);
    expect(c.spoken).toEqual([readNumber(10, 'native'), ...native(11, 18)]);
    expect(c.spoken.at(-1)).toBe('열여덟');
    expect(c.highlight).toEqual(['ar0', 'at0', 'at1', 'at2', 'at3', 'at4', 'at5', 'at6', 'at7']);
    expect(c.groupStarts).toBeUndefined();
    const back = run(s, { t: 'effectsConsumed' }, { t: 'helpDone' });
    expect(back.effects).toEqual([{ t: 'say', line: 'ask', vars: vars(23, 5) }]);
  });
  test('식 답은 무시한다', () => {
    const s = atSum();
    expect(def.reduce(s, eqAnswer(23, 5, '-'))).toBe(s);
  });
});

describe('scene (op "-")', () => {
  test('처음엔 칸·=·?, 식을 맞히면 칸 아래 "23 − 5", 차를 맞히면 ? 자리에 18', () => {
    const MINUS = '\u2212';
    expect(textsOf(init())).toEqual({ equals: '=', answer: '?' });
    const atSum = run(consumed(init()), eqAnswer(23, 5, '-'));
    expect(textsOf(atSum)).toEqual({ equals: '=', answer: '?', label: `23 ${MINUS} 5` });
    const solved = run(consumed(atSum), sumAnswer(18));
    expect(textsOf(solved)).toEqual({ equals: '=', answer: '18', label: `23 ${MINUS} 5` });
    expect(textsOf(run(solved, { t: 'effectsConsumed' })).answer).toBe('18');
  });
  test('식이 틀리면 숫자는 나타나지 않는다', () => {
    expect(textsOf(run(consumed(init()), eqAnswer(22, 5, '-')))).toEqual({ equals: '=', answer: '?' });
  });
  test('조각 자리는 칸 안에 있다', () => {
    const s = init(30, 9);
    const box = def.scene!(s)!.boxes.find((b) => b.id === 'a')!;
    for (const p of def.pieces(s)) {
      expect(p.home.x).toBeGreaterThan(box.x);
      expect(p.home.x).toBeLessThan(box.x + box.w);
    }
  });
});

describe('생성기가 만드는 모든 빼기 문제', () => {
  test('init → 조각 수는 a와 같고(막대 10), 빗금 조각 수는 b, 식 카드 정답 경로가 끝까지 간다', () => {
    const gen = createGenerator(steps.b3s4, createRng(11));
    for (let i = 0; i < 80; i++) {
      const p = gen.next();
      if (p.kind !== 'equation') throw new Error('kind');
      const s = def.init(p, { interaction: 'drag' }) as ToEquationState;
      const ps = def.pieces(s);
      expect(ps.reduce((n, x) => n + (x.kind === 'rod' ? 10 : 1), 0)).toBe(p.a);
      expect(ps.filter((x) => x.takenAway === true).length).toBe(p.b);
      const done = run(consumed(run(consumed(s), eqAnswer(p.a, p.b, '-'))), sumAnswer(p.sum), { t: 'effectsConsumed' });
      expect(done.phase).toBe('done');
      expect(done.result).toEqual({ correct: true, clean: true });
    }
  });
});
