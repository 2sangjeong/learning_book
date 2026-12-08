import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import type { ToEquationState } from '../../../src/logic/activities/toEquation.js';
import { readNumber } from '../../../src/logic/korean.js';
import type { Problem } from '../../../src/logic/problem.js';
import { createGenerator } from '../../../src/logic/generators/index.js';
import { createRng } from '../../../src/logic/rng.js';
import { steps } from '../../fixtures/steps.js';

const def = activities['to-equation'];
if (def === undefined) throw new Error('to-equation이 등록되지 않았다');
const eqOf = (a: number, b: number): Problem => ({
  kind: 'equation',
  a,
  b,
  sum: a + b,
  eqChoices: [{ a: a - 1, b }, { a, b }, { a, b: b + 1 }],
  choices: [a + b - 1, a + b, a + b + 1],
});
const init = (a = 17, b = 8, explain = false) => def.init(eqOf(a, b), { interaction: 'drag', explain }) as ToEquationState;
const run = (s: ToEquationState, ...as: Action[]) => as.reduce((st, x) => def.reduce(st, x) as ToEquationState, s);
const consumed = (s: ToEquationState) => run(s, { t: 'effectsConsumed' });
const vars = (a: number, b: number) => ({ a, b, sum: a + b });
const native = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => readNumber(from + i, 'native'));
const eqAnswer = (a: number, b: number): Action => ({ t: 'answer', value: { a, b } });
const sumAnswer = (n: number): Action => ({ t: 'answer', value: n });
const countOf = (e: Effect[]) => e.find((x) => x.t === 'countTogether') as Extract<Effect, { t: 'countTogether' }>;

describe('init', () => {
  test('17+8: 왼쪽 그림 막대 1·낱개 7, 오른쪽 그림 낱개 8, 모두 고정이고 묻는 단계는 식', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(ps.filter((p) => p.kind === 'rod')).toHaveLength(1);
    expect(ps.filter((p) => p.kind === 'unit')).toHaveLength(15);
    expect(ps.every((p) => p.fixed && p.slot === null)).toBe(true);
    expect(new Set(ps.map((p) => `${p.home.x},${p.home.y}`)).size).toBe(ps.length);
    expect(def.slots(s)).toEqual([]);
    expect(s.phase).toBe('ask');
    expect(s.askStage).toBe('equation');
    expect(s.effects).toEqual([
      { t: 'say', line: 'introPicture', vars: vars(17, 8) },
      { t: 'say', line: 'askEquation', vars: vars(17, 8) },
    ]);
  });
  test('오른쪽 낱개는 왼쪽 그림보다 오른쪽에 있다', () => {
    const ps = def.pieces(init());
    const leftMax = Math.max(...ps.filter((p) => p.id.startsWith('a')).map((p) => p.home.x));
    const right = ps.filter((p) => p.id.startsWith('b'));
    expect(right).toHaveLength(8);
    expect(Math.min(...right.map((p) => p.home.x))).toBeGreaterThan(leftMax + 1);
  });
  test('equation 문제가 아니거나 범위를 벗어나면 오류', () => {
    expect(() => def.init({ kind: 'count', n: 3, choices: [2, 3, 4] }, { interaction: 'drag' })).toThrow(/equation 문제가 아니다/);
    expect(() => def.init(eqOf(0, 3), { interaction: 'drag' })).toThrow(/범위/);
    expect(() => def.init(eqOf(35, 9), { interaction: 'drag' })).toThrow(/범위/);
  });
});

describe('식 단계', () => {
  test('정답 식 {17,8} → 합 단계, 같은 ask 단계에서 합을 묻는다(helpUsed false)', () => {
    const s = run(consumed(init()), eqAnswer(17, 8));
    expect(s.phase).toBe('ask');
    expect(s.askStage).toBe('sum');
    expect(s.helpUsed).toBe(false);
    expect(s.result).toBeNull();
    expect(s.effects).toEqual([{ t: 'say', line: 'ask', vars: vars(17, 8) }]);
  });
  test('오답 식 {16,8} → helping, 왼쪽 그림을 누적 고유어로, 오른쪽은 하나부터 센다', () => {
    const s = run(consumed(init()), eqAnswer(16, 8));
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.askStage).toBe('equation');
    expect(s.effects[0]).toEqual({ t: 'say', line: 'help', vars: vars(17, 8) });
    const c = countOf(s.effects);
    expect(c.spoken).toEqual([readNumber(10, 'native'), ...native(11, 17), ...native(1, 8)]);
    expect(c.spoken.slice(0, 2)).toEqual(['열', '열하나']);
    expect(c.spoken[8]).toBe('하나');
    expect(c.highlight).toHaveLength(c.spoken.length);
    expect(c.highlight.slice(0, 8)).toEqual(def.pieces(s).filter((p) => p.id.startsWith('a')).map((p) => p.id));
  });
  test('식 단계에서 숫자 답은 무시한다(같은 state 객체), 합과 같은 숫자여도 마찬가지', () => {
    const s = consumed(init());
    expect(def.reduce(s, sumAnswer(25))).toBe(s);
  });
  test('helpDone → 식을 다시 묻는다. 다시 맞혀도 합까지 clean:false', () => {
    const wrong = run(consumed(init()), eqAnswer(16, 8), { t: 'effectsConsumed' }, { t: 'helpDone' });
    expect(wrong.phase).toBe('ask');
    expect(wrong.askStage).toBe('equation');
    expect(wrong.effects).toEqual([{ t: 'say', line: 'askEquation', vars: vars(17, 8) }]);
    const done = run(consumed(wrong), eqAnswer(17, 8), { t: 'effectsConsumed' }, sumAnswer(25));
    expect(done.result).toEqual({ correct: true, clean: false });
  });
});

describe('합 단계', () => {
  const atSum = () => consumed(run(consumed(init()), eqAnswer(17, 8)));
  test('25 정답 → feedback, clean:true, 식 보여 주기', () => {
    const s = run(atSum(), sumAnswer(25));
    expect(s.phase).toBe('feedback');
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: vars(17, 8) }]);
    expect(run(s, { t: 'effectsConsumed' }).phase).toBe('done');
  });
  test('합 단계에서 식 답은 무시한다', () => {
    const s = atSum();
    expect(def.reduce(s, eqAnswer(17, 8))).toBe(s);
  });
  test('오답 합 24 → helping, 두 그림 전체를 열, 열하나 … 스물다섯으로 누적해 센다', () => {
    const s = run(atSum(), sumAnswer(24));
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.askStage).toBe('sum');
    const c = countOf(s.effects);
    expect(c.spoken).toEqual([readNumber(10, 'native'), ...native(11, 25)]);
    expect(c.spoken.at(-1)).toBe('스물다섯');
    expect(c.highlight).toEqual(def.pieces(s).filter((p) => p.id.startsWith('a')).map((p) => p.id).concat(def.pieces(s).filter((p) => p.id.startsWith('b')).map((p) => p.id)));
    const back = run(s, { t: 'effectsConsumed' }, { t: 'helpDone' });
    expect(back.phase).toBe('ask');
    expect(back.effects).toEqual([{ t: 'say', line: 'ask', vars: vars(17, 8) }]);
    const done = run(consumed(back), sumAnswer(25), { t: 'effectsConsumed' });
    expect(done.phase).toBe('done');
    expect(done.result).toEqual({ correct: true, clean: false });
  });
  test('막대 2개(22+9)는 열, 스물로 센 뒤 낱개를 스물하나부터 센다', () => {
    const s = run(consumed(run(consumed(init(22, 9)), eqAnswer(22, 9))), sumAnswer(30));
    expect(s.phase).toBe('helping');
    expect(countOf(s.effects).spoken.slice(0, 4)).toEqual(['열', '스물', '스물하나', '스물둘']);
    expect(countOf(s.effects).spoken.at(-1)).toBe('서른하나');
  });
});

describe('그림 배치와 단계별 표시(scene)', () => {
  const sceneOf = (s: ToEquationState) => def.scene!(s)!;
  const textsOf = (s: ToEquationState) => Object.fromEntries(sceneOf(s).texts.map((x) => [x.id, x.text]));
  test('처음엔 +·=·?만 보이고 칸은 3개', () => {
    const s = init();
    expect(sceneOf(s).boxes).toHaveLength(3);
    expect(textsOf(s)).toEqual({ plus: '+', equals: '=', answer: '?' });
  });
  test('식 카드를 맞히면 앞 수·뒤 수가 나타나고, 합은 아직 ?', () => {
    const s = run(consumed(init()), eqAnswer(17, 8));
    expect(textsOf(s)).toEqual({ plus: '+', equals: '=', answer: '?', a: '17', b: '8' });
  });
  test('식 카드가 틀리면(같이 세기 중에도) 숫자는 나타나지 않는다', () => {
    const s = run(consumed(init()), eqAnswer(16, 8));
    expect(s.phase).toBe('helping');
    expect(textsOf(s)).toEqual({ plus: '+', equals: '=', answer: '?' });
  });
  test('합이 틀려 같이 셀 때는 숫자 둘은 남고 ?도 그대로', () => {
    const s = run(consumed(run(consumed(init()), eqAnswer(17, 8))), sumAnswer(24));
    expect(s.phase).toBe('helping');
    expect(textsOf(s)).toEqual({ plus: '+', equals: '=', answer: '?', a: '17', b: '8' });
  });
  test('합을 맞히면(feedback·done) ? 자리에 합', () => {
    const atSum = consumed(run(consumed(init()), eqAnswer(17, 8)));
    const solved = run(atSum, sumAnswer(25));
    expect(textsOf(solved).answer).toBe('25');
    expect(textsOf(run(solved, { t: 'effectsConsumed' })).answer).toBe('25');
  });
  test('조각 자리는 배치 계산과 같고 칸 안에 있다', () => {
    const s = init(22, 9);
    const sc = sceneOf(s);
    const a = sc.boxes.find((b) => b.id === 'a')!;
    const b = sc.boxes.find((b) => b.id === 'b')!;
    for (const p of def.pieces(s)) {
      const box = p.id.startsWith('a') ? a : b;
      expect(p.home.x).toBeGreaterThan(box.x);
      expect(p.home.x).toBeLessThan(box.x + box.w);
    }
  });
  test('같이 세기는 앞 칸을 다 센 뒤 쉬고 뒤 칸을 센다: groupStarts가 뒤 칸 첫 낱말 자리', () => {
    const wrongEq = countOf(run(consumed(init()), eqAnswer(16, 8)).effects);
    expect(wrongEq.groupStarts).toEqual([8]); // 앞 칸 = 막대 1 + 낱개 7
    const wrongSum = countOf(run(consumed(run(consumed(init(22, 9)), eqAnswer(22, 9))), sumAnswer(30)).effects);
    expect(wrongSum.groupStarts).toEqual([4]); // 막대 2 + 낱개 2
    expect(wrongSum.highlight.slice(0, 4).every((id) => id.startsWith('a'))).toBe(true);
    expect(wrongSum.highlight.slice(4).every((id) => id.startsWith('b'))).toBe(true);
  });
});

describe('registry', () => {
  test('8단계 활동이 모두 등록되어 있고 to-equation은 누르기를 쓰지 않는다', () => {
    expect(Object.keys(activities).sort()).toEqual(['bundle-ten', 'combine', 'count-objects', 'cross-ten', 'place-value-build', 'ten-frame-add', 'ten-frame-fill', 'to-equation']);
    expect(def.type).toBe('to-equation');
    expect(def.supportsTap).toBe(false);
  });
});

describe('그 밖의 입력', () => {
  test('끌기·누르기·다 했어요는 무시한다', () => {
    const s = init();
    expect(def.reduce(s, { t: 'tap', pieceId: 'a0' })).toBe(s);
    expect(def.reduce(s, { t: 'drop', pieceId: 'b0', at: { x: 0, y: 0 } })).toBe(s);
    expect(def.reduce(s, { t: 'submit' })).toBe(s);
  });
  test('ask가 아닐 때 답은 무시하고 helpDone도 helping이 아니면 무시한다', () => {
    const s = init();
    const helping = run(consumed(s), eqAnswer(16, 8));
    expect(def.reduce(helping, eqAnswer(17, 8))).toBe(helping);
    expect(def.reduce(s, { t: 'helpDone' })).toBe(s);
  });
  test('생성기가 만드는 모든 문제로 init이 된다(a 5..22, b 2..9)', () => {
    const gen = createGenerator(steps.b2s4, createRng(7));
    for (let i = 0; i < 60; i++) {
      const p = gen.next();
      const s = def.init(p, { interaction: 'drag' });
      expect(def.pieces(s).length).toBe(p.kind === 'equation' ? Math.floor(p.a / 10) + (p.a % 10) + p.b : -1);
    }
  });
});
