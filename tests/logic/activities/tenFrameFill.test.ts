import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import type { TenFrameFillState } from '../../../src/logic/activities/tenFrameFill.js';
import { renderLine } from '../../../src/logic/lines.js';
import type { Problem } from '../../../src/logic/problem.js';
import { steps } from '../../fixtures/steps.js';

const def = activities['ten-frame-fill'];
if (def === undefined) throw new Error('ten-frame-fill이 등록되지 않았다');
const p3: Problem = { kind: 'fill', a: 3, answer: 7, choices: [5, 6, 7] };
const init = (p: Problem = p3, explain = false) => def.init(p, { interaction: 'drag', explain }) as TenFrameFillState;
const run = (s: TenFrameFillState, ...as: Action[]) => as.reduce((st, a) => def.reduce(st, a) as TenFrameFillState, s);
const centerOf = (id: string) => def.slots(init()).find((x) => x.id === id)!.center;
const dropAt = (pieceId: string, slot: string): Action => ({ t: 'drop', pieceId, at: centerOf(slot) });
const consumed = (s: TenFrameFillState) => run(s, { t: 'effectsConsumed' });
const fresh = (p: Problem = p3, explain = false) => consumed(init(p, explain));
/** a개 뒤의 빈 칸 f{a}.. 에 낱개 l0.. 를 count개 놓는다 */
const fillSlots = (s: TenFrameFillState, count: number) =>
  Array.from({ length: count }).reduce<TenFrameFillState>((st, _, i) => run(st, dropAt('l' + i, 'f' + (3 + i))), s);
const togetherOf = (s: TenFrameFillState) => s.effects.find((e): e is Extract<Effect, { t: 'countTogether' }> => e.t === 'countTogether');
const VARS = { a: 3, answer: 7 };

describe('init', () => {
  test('a칸 채움(fixed), 낱개 10개, 말풍선 intro', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(ps.filter((x) => x.fixed).map((x) => x.slot)).toEqual(['f0', 'f1', 'f2']);
    expect(ps.filter((x) => !x.fixed)).toHaveLength(10);
    expect(ps.filter((x) => !x.fixed).every((x) => x.slot === null)).toBe(true);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars: VARS }]);
    expect(def.slots(s)).toHaveLength(10);
    expect(def.supportsTap).toBe(false);
  });
  test('fill이 아닌 문제나 a가 1..9가 아니면 거부', () => {
    expect(() => def.init({ kind: 'build', n: 3 }, { interaction: 'drag' })).toThrow(/fill 문제/);
    expect(() => def.init({ kind: 'fill', a: 0, answer: 10, choices: [] }, { interaction: 'drag' })).toThrow(/a는 1..9/);
    expect(() => def.init({ kind: 'fill', a: 10, answer: 0, choices: [] }, { interaction: 'drag' })).toThrow(/a는 1..9/);
  });
  test('문제를 낸 말: 3개가 있어 → 세 개, 식은 삼 더하기 칠은 십', () => {
    const lines = steps.b1s2.lines;
    expect(renderLine(lines['intro']!, VARS).speech).toBe('세개가 있어. 열 칸을 채워 볼까?');
    expect(renderLine(lines['ask']!, VARS).speech).toBe('몇 개 더 필요할까?');
  });
});

describe('manipulate', () => {
  test('빈 칸에 놓으면 snap, 아직 manipulate', () => {
    const s = run(fresh(), dropAt('l0', 'f3'));
    expect(s.effects).toEqual([{ t: 'snap', pieceId: 'l0', slot: 'f3' }]);
    expect(s.phase).toBe('manipulate');
  });
  test('멀리 놓으면 return, 제자리', () => {
    const s = run(fresh(), { t: 'drop', pieceId: 'l0', at: { x: 20, y: 20 } });
    expect(s.effects).toEqual([{ t: 'return', pieceId: 'l0' }]);
    expect(def.pieces(s).find((x) => x.id === 'l0')?.slot).toBeNull();
  });
  test('a=3: 7개를 놓으면 틀이 차서 ask(막대로 묶지 않는다)', () => {
    const s = fillSlots(fresh(), 7);
    expect(s.phase).toBe('ask');
    expect(s.effects.filter((e) => e.t === 'snap')).toHaveLength(7);
    expect(s.effects.some((e) => e.t === 'bundle')).toBe(false);
    expect(s.effects.at(-1)).toEqual({ t: 'say', line: 'ask', vars: VARS });
    const ps = def.pieces(s);
    expect(ps.filter((x) => x.slot !== null)).toHaveLength(10);
    expect(ps.filter((x) => x.kind === 'rod')).toHaveLength(0);
  });
  test('6개까지는 ask가 아니다', () => {
    expect(fillSlots(fresh(), 6).phase).toBe('manipulate');
  });
  test('틀이 찼을 때(explain 모드는 ask로 가지 않는다) 놓으면 return', () => {
    const s = consumed(fillSlots(fresh(p3, true), 7));
    expect(s.phase).toBe('manipulate');
    const r = run(s, { t: 'drop', pieceId: 'l7', at: centerOf('f0') });
    expect(r.effects).toEqual([{ t: 'return', pieceId: 'l7' }]);
    expect(def.pieces(r).find((x) => x.id === 'l7')?.slot).toBeNull();
  });
  test('ask 이후의 drop, fixed·없는 조각 drop은 같은 state 객체', () => {
    const ask = fillSlots(fresh(), 7);
    expect(def.reduce(ask, { t: 'drop', pieceId: 'l7', at: centerOf('f0') })).toBe(ask);
    const s = init();
    expect(def.reduce(s, { t: 'drop', pieceId: 'a0', at: { x: 9, y: 9 } })).toBe(s);
    expect(def.reduce(s, { t: 'drop', pieceId: 'nope', at: { x: 9, y: 9 } })).toBe(s);
  });
  test('manipulate 중 answer·helpDone은 같은 state 객체, tap·submit도 무시', () => {
    const s = fresh();
    for (const a of [{ t: 'answer', value: 7 }, { t: 'helpDone' }, { t: 'tap', pieceId: 'l0' }, { t: 'submit' }] as Action[]) {
      expect(def.reduce(s, a)).toBe(s);
    }
  });
  test('a=9는 낱개 하나로 바로 ask', () => {
    const p9: Problem = { kind: 'fill', a: 9, answer: 1, choices: [1, 2, 3] };
    expect(run(fresh(p9), dropAt('l0', 'f9')).phase).toBe('ask');
  });
});

describe('ask 이후', () => {
  const toAsk = () => consumed(fillSlots(fresh(), 7));
  test('정답 7: clean, showEquation, 식은 "3 + 7 = 10"', () => {
    let s = run(toAsk(), { t: 'answer', value: 7 });
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.phase).toBe('feedback');
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: VARS }]);
    const eq = renderLine(steps.b1s2.lines['equation']!, VARS);
    expect(eq.display).toBe('3 + 7 = 10');
    expect(eq.speech).toBe('삼 더하기 칠은 십');
    expect(def.reduce(s, { t: 'answer', value: 6 })).toBe(s);
    s = run(s, { t: 'effectsConsumed' });
    expect(s.phase).toBe('done');
  });
  test('6 오답 → helping, 같이 세기는 넣은 블록만 [하나..일곱], 강조는 그 블록들', () => {
    const s = run(toAsk(), { t: 'answer', value: 6 });
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.effects).toContainEqual({ t: 'say', line: 'help', vars: VARS });
    const ct = togetherOf(s);
    expect(ct?.spoken).toEqual(['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱']);
    expect(ct?.highlight).toEqual(['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6']);
    expect(def.reduce(s, { t: 'answer', value: 7 })).toBe(s); // helping 중 answer 무시
  });
  test('같이 세기가 끝나면 다시 묻고, 맞히면 clean:false', () => {
    let s = run(toAsk(), { t: 'answer', value: 6 });
    s = run(consumed(s), { t: 'helpDone' });
    expect(s.phase).toBe('ask');
    expect(s.effects).toEqual([{ t: 'say', line: 'ask', vars: VARS }]);
    s = run(s, { t: 'answer', value: 7 });
    expect(s.result).toEqual({ correct: true, clean: false });
  });
  test('같이 세기는 칸 순서대로(나중에 놓은 낱개가 앞 칸이어도 칸 순서)', () => {
    let s = fresh();
    s = run(s, dropAt('l5', 'f3'), dropAt('l0', 'f4'), dropAt('l1', 'f5'), dropAt('l2', 'f6'), dropAt('l3', 'f7'), dropAt('l4', 'f8'), dropAt('l6', 'f9'));
    expect(s.phase).toBe('ask');
    expect(togetherOf(run(s, { t: 'answer', value: 5 }))?.highlight).toEqual(['l5', 'l0', 'l1', 'l2', 'l3', 'l4', 'l6']);
  });
  test('틀에 놓은 낱개를 멀리 끌어내면 칸이 비워지고 다시 놓을 수 있다', () => {
    const s = run(fresh(), dropAt('l0', 'f3'), { t: 'drop', pieceId: 'l0', at: { x: 20, y: 20 } });
    expect(def.pieces(s).find((x) => x.id === 'l0')?.slot).toBeNull();
    expect(run(consumed(s), dropAt('l1', 'f3')).effects).toEqual([{ t: 'snap', pieceId: 'l1', slot: 'f3' }]);
  });
});

describe('effects 누적', () => {
  test('consume 전에 연달아 놓으면 효과가 순서대로 쌓이고 effectsConsumed로 비워진다', () => {
    const s = run(init(), dropAt('l0', 'f3'), { t: 'drop', pieceId: 'l1', at: { x: 20, y: 20 } });
    expect(s.effects.map((e) => e.t)).toEqual(['say', 'snap', 'return']);
    expect(consumed(s).effects).toEqual([]);
    const c = consumed(s);
    expect(def.reduce(c, { t: 'effectsConsumed' })).toBe(c);
  });
});

describe('registry', () => {
  test('ten-frame-fill이 등록되어 있다', () => {
    expect(def.type).toBe('ten-frame-fill');
    expect(activities['place-value-build']).toBeUndefined();
  });
});
