import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import type { CombineState } from '../../../src/logic/activities/combine.js';
import type { Problem } from '../../../src/logic/problem.js';

const def = activities['combine'];
if (def === undefined) throw new Error('combine이 등록되지 않았다');
const p123: Problem = { kind: 'add', a: 12, b: 3, sum: 15, choices: [14, 15, 16] };
const init = (p: Problem = p123, explain = false) => def.init(p, { interaction: 'drag', explain }) as CombineState;
const run = (s: CombineState, ...as: Action[]) => as.reduce((st, a) => def.reduce(st, a) as CombineState, s);
const consumed = (s: CombineState) => run(s, { t: 'effectsConsumed' });
const fresh = (p: Problem = p123, explain = false) => consumed(init(p, explain));
const centerOf = (id: string) => def.slots(init()).find((x) => x.id === id)!.center;
const dropAt = (pieceId: string, slot: string): Action => ({ t: 'drop', pieceId, at: centerOf(slot) });
const says = (s: CombineState) => s.effects.filter((e): e is Extract<Effect, { t: 'say' }> => e.t === 'say');
const vars = (k: number) => ({ a: 12, b: 3, sum: 15, k });
// 12 = 막대 1 + 낱개 2: 낱개 칸 o0, o1은 a의 낱개가 차지한다.
const toAsk = (p: Problem = p123) => run(fresh(p), dropAt('l0', 'o2'), dropAt('l1', 'o3'), dropAt('l2', 'o4'));

describe('init', () => {
  test('12+3: 막대 1(고정), a의 낱개 2(고정, 낱개 칸 앞쪽), b의 낱개 3(끌어 놓을 것), 말풍선 intro', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(ps.filter((x) => x.kind === 'rod')).toEqual([expect.objectContaining({ id: 'ar0', fixed: true, slot: null })]);
    expect(ps.filter((x) => x.kind === 'unit' && x.fixed).map((x) => x.slot)).toEqual(['o0', 'o1']);
    expect(ps.filter((x) => !x.fixed)).toHaveLength(3);
    expect(ps.filter((x) => !x.fixed).every((x) => x.slot === null)).toBe(true);
    expect(def.slots(s)).toHaveLength(10);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars: vars(12) }]);
  });
  test('막대 둘(a=21)과 낱개 없음(a=20)도 만든다', () => {
    const s = init({ kind: 'add', a: 20, b: 4, sum: 24, choices: [] });
    expect(def.pieces(s).filter((x) => x.kind === 'rod')).toHaveLength(2);
    expect(def.pieces(s).filter((x) => x.fixed && x.kind === 'unit')).toHaveLength(0);
  });
  test('add가 아니거나 낱개가 10이 되는 문제는 거부', () => {
    expect(() => def.init({ kind: 'build', n: 3 }, { interaction: 'drag' })).toThrow(/add 문제/);
    expect(() => def.init({ kind: 'add', a: 18, b: 3, sum: 21, choices: [] }, { interaction: 'drag' })).toThrow(/낱개가 9/);
    expect(() => def.init({ kind: 'add', a: 5, b: 0, sum: 5, choices: [] }, { interaction: 'drag' })).toThrow(/낱개가 9/);
  });
  test('탭 미지원', () => {
    const s = init();
    expect(def.supportsTap).toBe(false);
    expect(run(s, { t: 'tap', pieceId: 'l0' })).toBe(s);
    expect(run(s, { t: 'submit' })).toBe(s);
  });
});

describe('manipulate', () => {
  test('12+3: 틱 spoken [열셋,열넷,열다섯], ask, 15 정답, equation', () => {
    let s = fresh();
    const ticks: number[] = [];
    for (const [id, slot] of [['l0', 'o2'], ['l1', 'o3'], ['l2', 'o4']] as const) {
      s = run(s, dropAt(id, slot));
      expect(s.effects[0]).toEqual({ t: 'snap', pieceId: id, slot });
      ticks.push(...says(s).filter((e) => e.line === 'countTick').map((e) => e.vars['k'] as number));
      s = consumed(s);
    }
    expect(ticks).toEqual([13, 14, 15]); // a에서 이어 센다
    const all = toAsk();
    expect(all.phase).toBe('ask');
    expect(all.effects.map((e) => e.t)).toEqual(['snap', 'say', 'snap', 'say', 'snap', 'say', 'say']);
    expect(all.effects.at(-1)).toEqual({ t: 'say', line: 'ask', vars: vars(12) });
    const ok = run(consumed(all), { t: 'answer', value: 15 });
    expect(ok.result).toEqual({ correct: true, clean: true });
    expect(ok.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: vars(12) }]);
    expect(run(ok, { t: 'effectsConsumed' }).phase).toBe('done');
  });
  test('countTick의 k는 놓을 때마다 a에서 이어진다', () => {
    const s = run(fresh(), dropAt('l0', 'o2'));
    expect(s.effects).toEqual([{ t: 'snap', pieceId: 'l0', slot: 'o2' }, { t: 'say', line: 'countTick', vars: vars(13) }]);
    expect(s.phase).toBe('manipulate');
  });
  test('멀리 놓으면 return만(틱 없음), 제자리', () => {
    const s = run(fresh(), { t: 'drop', pieceId: 'l0', at: { x: 40, y: 40 } });
    expect(s.effects).toEqual([{ t: 'return', pieceId: 'l0' }]);
    expect(def.pieces(s).find((x) => x.id === 'l0')?.slot).toBeNull();
  });
  test('놓은 낱개를 다른 칸으로 옮기면 snap만(틱 없음), 멀리 빼내면 칸이 비고 다음 틱은 이어서', () => {
    let s = run(fresh(), dropAt('l0', 'o2'));
    s = run(consumed(s), dropAt('l0', 'o5'));
    expect(s.effects).toEqual([{ t: 'snap', pieceId: 'l0', slot: 'o5' }]);
    s = run(consumed(s), { t: 'drop', pieceId: 'l0', at: { x: 40, y: 40 } });
    expect(def.pieces(s).find((x) => x.id === 'l0')?.slot).toBeNull();
    s = run(consumed(s), dropAt('l1', 'o2'));
    expect(says(s)).toEqual([{ t: 'say', line: 'countTick', vars: vars(13) }]);
  });
  test('a의 낱개 칸(찬 칸) 위에 놓고 가까이 빈 칸이 없으면 return', () => {
    expect(run(fresh(), { t: 'drop', pieceId: 'l0', at: { x: centerOf('o0').x - 0.1, y: centerOf('o0').y } }).effects).toEqual([{ t: 'return', pieceId: 'l0' }]);
  });
  test('fixed(a의 막대·낱개)와 없는 조각 drop은 같은 state 객체', () => {
    const s = init();
    expect(def.reduce(s, { t: 'drop', pieceId: 'ar0', at: { x: 9, y: 9 } })).toBe(s);
    expect(def.reduce(s, { t: 'drop', pieceId: 'a0', at: { x: 9, y: 9 } })).toBe(s);
    expect(def.reduce(s, { t: 'drop', pieceId: 'nope', at: { x: 9, y: 9 } })).toBe(s);
  });
  test('manipulate 중 answer·helpDone·빈 effectsConsumed는 같은 state 객체, ask 이후 drop은 무시', () => {
    const s = fresh();
    expect(def.reduce(s, { t: 'answer', value: 15 })).toBe(s);
    expect(def.reduce(s, { t: 'helpDone' })).toBe(s);
    expect(def.reduce(s, { t: 'effectsConsumed' })).toBe(s);
    const a = toAsk();
    expect(def.reduce(a, { t: 'drop', pieceId: 'l0', at: { x: 40, y: 40 } })).toBe(a);
  });
});

describe('ask 이후', () => {
  test('오답 → 같이 세기 spoken [열,열하나,…,열다섯], 맞히면 clean:false', () => {
    let s = run(consumed(toAsk()), { t: 'answer', value: 14 });
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    const ct = s.effects.find((e): e is Extract<Effect, { t: 'countTogether' }> => e.t === 'countTogether');
    expect(ct?.spoken).toEqual(['열', '열하나', '열둘', '열셋', '열넷', '열다섯']);
    expect(ct?.highlight).toEqual(['ar0', 'a0', 'a1', 'l0', 'l1', 'l2']);
    expect(s.effects).toContainEqual({ t: 'say', line: 'help', vars: vars(12) });
    expect(def.reduce(s, { t: 'answer', value: 15 })).toBe(s);
    s = run(s, { t: 'helpDone' });
    expect(s.phase).toBe('ask');
    expect(s.effects.at(-1)).toEqual({ t: 'say', line: 'ask', vars: vars(12) });
    s = run(s, { t: 'answer', value: 15 });
    expect(s.result).toEqual({ correct: true, clean: false });
  });
  test('막대 없는 5+3은 하나부터 센다', () => {
    const p: Problem = { kind: 'add', a: 5, b: 3, sum: 8, choices: [7, 8, 9] };
    const s = run(fresh(p), dropAt('l0', 'o5'), dropAt('l1', 'o6'), dropAt('l2', 'o7'), { t: 'answer', value: 7 });
    const ct = s.effects.find((e): e is Extract<Effect, { t: 'countTogether' }> => e.t === 'countTogether');
    expect(ct?.spoken).toEqual(['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟']);
  });
});

describe('explain', () => {
  test('explain 모드는 다 놓아도 ask로 가지 않고 answer도 무시', () => {
    const s = run(fresh(p123, true), dropAt('l0', 'o2'), dropAt('l1', 'o3'), dropAt('l2', 'o4'));
    expect(s.phase).toBe('manipulate');
    expect(says(s).map((e) => e.line)).toEqual(['countTick', 'countTick', 'countTick']);
    expect(def.reduce(s, { t: 'answer', value: 15 })).toBe(s);
  });
});

describe('registry', () => {
  test('combine이 등록되어 있다', () => {
    expect(def.type).toBe('combine');
    expect(activities['to-equation']).toBeUndefined();
  });
});
