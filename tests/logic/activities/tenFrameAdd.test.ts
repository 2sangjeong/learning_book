import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import type { TenFrameAddState } from '../../../src/logic/activities/tenFrameAdd.js';
import type { Problem } from '../../../src/logic/problem.js';

const def = activities['ten-frame-add'];
if (def === undefined) throw new Error('ten-frame-add가 등록되지 않았다');
const p85: Problem = { kind: 'add', a: 8, b: 5, sum: 13, choices: [11, 12, 13] };
const init = (p: Problem = p85, explain = false) =>
  def.init(p, { interaction: 'drag', explain }) as TenFrameAddState;
const run = (s: TenFrameAddState, ...as: Action[]) =>
  as.reduce((st, a) => def.reduce(st, a) as TenFrameAddState, s);
const centerOf = (id: string) => def.slots(init()).find((x) => x.id === id)!.center;
const dropAt = (pieceId: string, slot: string): Action => ({ t: 'drop', pieceId, at: centerOf(slot) });
const consumed = (s: TenFrameAddState) => run(s, { t: 'effectsConsumed' });
const fresh = (p: Problem = p85, explain = false) => consumed(init(p, explain));
const toAsk = (p: Problem = p85) => run(fresh(p), dropAt('l0', 'f8'), dropAt('l1', 'f9'));

describe('init', () => {
  test('8칸 채움(fixed), 낱개 5개, 말풍선 intro', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(ps.filter((x) => x.fixed)).toHaveLength(8);
    expect(ps.filter((x) => x.fixed).map((x) => x.slot)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7']);
    expect(ps.filter((x) => !x.slot)).toHaveLength(5);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars: { a: 8, b: 5, sum: 13, fill: 2, rest: 3 } }]);
    expect(def.slots(s)).toHaveLength(10);
  });
  test('add가 아닌 문제나 10을 못 넘기는 문제는 거부', () => {
    expect(() => def.init({ kind: 'build', n: 3 }, { interaction: 'drag' })).toThrow(/add 문제/);
    expect(() => def.init({ kind: 'add', a: 3, b: 4, sum: 7, choices: [] }, { interaction: 'drag' })).toThrow(/10을 넘기는/);
    expect(() => def.init({ kind: 'add', a: 10, b: 4, sum: 14, choices: [] }, { interaction: 'drag' })).toThrow(/10을 넘기는/);
  });
  test('탭 미지원', () => {
    expect(def.supportsTap).toBe(false);
    const s = init();
    expect(run(s, { t: 'tap', pieceId: 'l0' })).toBe(s);
    expect(run(s, { t: 'submit' })).toBe(s);
  });
});

describe('manipulate', () => {
  test('빈 칸에 놓으면 snap 효과', () => {
    const s = run(fresh(), dropAt('l0', 'f8'));
    expect(s.effects).toEqual([{ t: 'snap', pieceId: 'l0', slot: 'f8' }]);
    expect(def.pieces(s).find((x) => x.id === 'l0')?.slot).toBe('f8');
    expect(s.phase).toBe('manipulate');
  });
  test('멀리 놓으면 return 효과, 제자리', () => {
    const s = run(fresh(), { t: 'drop', pieceId: 'l0', at: { x: 20, y: 20 } });
    expect(s.effects).toEqual([{ t: 'return', pieceId: 'l0' }]);
    expect(def.pieces(s).find((x) => x.id === 'l0')?.slot).toBeNull();
  });
  test('틀에 놓은 낱개를 멀리 끌어내면 칸이 비워진다', () => {
    const s = run(fresh(), dropAt('l0', 'f8'), { t: 'drop', pieceId: 'l0', at: { x: 20, y: 20 } });
    expect(def.pieces(s).find((x) => x.id === 'l0')?.slot).toBeNull();
    expect(run(consumed(s), dropAt('l1', 'f8')).effects).toEqual([{ t: 'snap', pieceId: 'l1', slot: 'f8' }]);
  });
  test('찬 칸 위에 놓고 주변 1.0 안에 빈 칸이 없으면 return', () => {
    expect(run(fresh(), { t: 'drop', pieceId: 'l0', at: centerOf('f0') }).effects).toEqual([{ t: 'return', pieceId: 'l0' }]);
  });
  test('10칸이 차면 bundle 효과(10개)와 ask', () => {
    const s = toAsk();
    const bundle = s.effects.find((e): e is Extract<Effect, { t: 'bundle' }> => e.t === 'bundle');
    expect(bundle?.pieceIds).toHaveLength(10);
    expect(bundle?.rodId).toBe('r0');
    expect(s.phase).toBe('ask');
    expect(s.effects).toContainEqual({ t: 'say', line: 'ask', vars: { a: 8, b: 5, sum: 13, fill: 2, rest: 3 } });
    const ps = def.pieces(s);
    expect(ps.filter((x) => x.kind === 'rod')).toHaveLength(1);
    expect(ps.filter((x) => x.kind === 'unit')).toHaveLength(3);
    expect(ps.every((x) => x.slot === null)).toBe(true);
  });
  test('fixed 조각 drop과 없는 조각 drop은 같은 state 객체', () => {
    const s = init();
    expect(def.reduce(s, { t: 'drop', pieceId: 'a0', at: { x: 9, y: 9 } })).toBe(s);
    expect(def.reduce(s, { t: 'drop', pieceId: 'nope', at: { x: 9, y: 9 } })).toBe(s);
  });
  test('manipulate 중 answer·helpDone·빈 effectsConsumed는 같은 state 객체', () => {
    const s = run(init(), { t: 'effectsConsumed' });
    expect(s.effects).toEqual([]);
    expect(def.reduce(s, { t: 'answer', value: 13 })).toBe(s);
    expect(def.reduce(s, { t: 'helpDone' })).toBe(s);
    expect(def.reduce(s, { t: 'effectsConsumed' })).toBe(s);
  });
  test('ask 이후 drop은 무시', () => {
    const s = toAsk();
    expect(def.reduce(s, { t: 'drop', pieceId: 'l2', at: centerOf('f0') })).toBe(s);
  });
});

describe('effects 누적', () => {
  test('consume 전에 연달아 drop하면 효과가 순서대로 쌓이고 effectsConsumed로 비워진다', () => {
    const s = run(init(), dropAt('l0', 'f8'), { t: 'drop', pieceId: 'l1', at: { x: 20, y: 20 } });
    expect(s.effects.map((e) => e.t)).toEqual(['say', 'snap', 'return']);
    expect(s.effects[1]).toEqual({ t: 'snap', pieceId: 'l0', slot: 'f8' });
    expect(consumed(s).effects).toEqual([]);
  });
  test('bundle·ask 효과와 오답 효과도 쌓인다', () => {
    const s = run(init(), dropAt('l0', 'f8'), dropAt('l1', 'f9'), { t: 'answer', value: 12 });
    expect(s.effects.map((e) => e.t)).toEqual(['say', 'snap', 'snap', 'bundle', 'say', 'say', 'countTogether']);
    const h = run(s, { t: 'helpDone' });
    expect(h.effects.map((e) => e.t)).toEqual(['say', 'snap', 'snap', 'bundle', 'say', 'say', 'countTogether', 'say']);
    const ok = run(h, { t: 'answer', value: 13 });
    expect(ok.effects.at(-1)?.t).toBe('showEquation');
    expect(ok.effects).toHaveLength(9);
    expect(consumed(ok).effects).toEqual([]);
  });
});

describe('ask 이후', () => {
  test('틀리면 helping + 같이 세기, 다시 맞히면 clean:false', () => {
    let s = consumed(toAsk());
    s = run(s, { t: 'answer', value: 12 });
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.effects).toContainEqual(
      expect.objectContaining({ t: 'countTogether', spoken: ['열', '열하나', '열둘', '열셋'] }),
    );
    const ct = s.effects.find((e): e is Extract<Effect, { t: 'countTogether' }> => e.t === 'countTogether');
    expect(ct?.highlight).toHaveLength(ct?.spoken.length ?? -1);
    expect(ct?.highlight[0]).toBe('r0');
    expect(s.effects).toContainEqual({ t: 'say', line: 'help', vars: { a: 8, b: 5, sum: 13, fill: 2, rest: 3 } });
    expect(def.reduce(s, { t: 'answer', value: 13 })).toBe(s); // helping 중 answer 무시
    s = run(s, { t: 'helpDone' });
    expect(s.phase).toBe('ask');
    s = run(s, { t: 'answer', value: 13 });
    expect(s.result).toEqual({ correct: true, clean: false });
    expect(s.phase).toBe('feedback');
  });
  test('바로 맞히면 clean:true, showEquation 후 effectsConsumed로 done', () => {
    let s = run(consumed(toAsk()), { t: 'answer', value: 13 });
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: { a: 8, b: 5, sum: 13, fill: 2, rest: 3 } }]);
    expect(def.reduce(s, { t: 'answer', value: 12 })).toBe(s);
    s = run(s, { t: 'effectsConsumed' });
    expect(s.phase).toBe('done');
    expect(s.effects).toEqual([]);
    expect(def.reduce(s, { t: 'effectsConsumed' })).toBe(s);
    expect(s.result).toEqual({ correct: true, clean: true });
  });
  test('effectsConsumed는 효과를 비운다', () => {
    const s = run(toAsk(), { t: 'effectsConsumed' });
    expect(s.effects).toEqual([]);
    expect(s.phase).toBe('ask');
  });
  test('9+7: 막대 1개 + 낱개 6개까지 같이 세기', () => {
    const p97: Problem = { kind: 'add', a: 9, b: 7, sum: 16, choices: [14, 15, 16] };
    const s = run(fresh(p97), dropAt('l0', 'f9'), { t: 'answer', value: 15 });
    expect(s.phase).toBe('helping');
    const ct = s.effects.find((e): e is Extract<Effect, { t: 'countTogether' }> => e.t === 'countTogether');
    expect(ct?.spoken).toEqual(['열', '열하나', '열둘', '열셋', '열넷', '열다섯', '열여섯']);
  });
});

describe('explain', () => {
  test('explain 모드는 ask로 가지 않고 answer도 무시', () => {
    const s = run(fresh(p85, true), dropAt('l0', 'f8'), dropAt('l1', 'f9'));
    expect(s.phase).toBe('manipulate');
    expect(s.effects.map((e) => e.t)).toEqual(['snap', 'snap', 'bundle']);
    expect(def.reduce(s, { t: 'answer', value: 13 })).toBe(s);
    // 틀이 비었으므로 남은 낱개를 계속 놓을 수 있다
    expect(run(consumed(s), dropAt('l2', 'f0')).effects).toEqual([{ t: 'snap', pieceId: 'l2', slot: 'f0' }]);
  });
});

describe('registry', () => {
  test('ten-frame-add가 등록되어 있다', () => {
    expect(def.type).toBe('ten-frame-add');
    expect(activities['to-equation']).toBeUndefined(); // 아직 구현되지 않은 활동
  });
});
