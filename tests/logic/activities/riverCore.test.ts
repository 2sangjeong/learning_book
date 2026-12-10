import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect, PieceView } from '../../../src/logic/activities/contract.js';
import { countdownK, inRiver, moveOnSlots, riverSlots, withTaken } from '../../../src/logic/activities/riverCore.js';
import type { RiverState } from '../../../src/logic/activities/riverCore.js';
import type { Problem } from '../../../src/logic/problem.js';

const take = activities['take-away'];
const tenTake = activities['ten-frame-take'];
if (take === undefined || tenTake === undefined) throw new Error('강 활동이 등록되지 않았다');

const sub = (a: number, b: number): Problem => ({ kind: 'sub', a, b, diff: a - b, choices: [a - b - 1, a - b, a - b + 1] });
const VARS = { a: 13, b: 2, diff: 11 };
const init = (p: Problem = sub(13, 2), explain = false) => take.init(p, { interaction: 'drag', explain }) as RiverState;
const run = (s: RiverState, ...as: Action[]) => as.reduce((st, a) => take.reduce(st, a) as RiverState, s);
const fresh = (p: Problem = sub(13, 2)) => run(init(p), { t: 'effectsConsumed' });
const centerOf = (id: string, s: RiverState = init()) => take.slots(s).find((x) => x.id === id)!.center;
const dropAt = (pieceId: string, slot: string): Action => ({ t: 'drop', pieceId, at: centerOf(slot) });
const slotOf = (s: RiverState, id: string) => take.pieces(s).find((x) => x.id === id)?.slot;
const says = (s: RiverState) => s.effects.filter((e): e is Extract<Effect, { t: 'say' }> => e.t === 'say');

describe('init(13 - 2, take-away)', () => {
  test('막대 1 + 틀 낱개 3, 강 칸 2개, intro vars {a:13,b:2,diff:11}', () => {
    const s = init();
    const ps = take.pieces(s);
    expect(ps.filter((p) => p.kind === 'rod').map((p) => [p.id, p.fixed, p.slot])).toEqual([['r0', true, null]]);
    const units = ps.filter((p) => p.kind === 'unit');
    expect(units.map((p) => p.slot)).toEqual(['f0', 'f1', 'f2']);
    expect(units.every((p) => !p.fixed && p.added === undefined)).toBe(true);
    const slots = take.slots(s);
    expect(slots.filter((x) => x.zone === 'river').map((x) => [x.id, x.center])).toEqual([
      ['rv0', { x: 7, y: 0 }],
      ['rv1', { x: 8, y: 0 }],
    ]);
    expect(slots.filter((x) => x.zone === 'frame')).toHaveLength(10);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars: VARS }]);
  });
  test('explain이면 시작 문장은 explain 하나', () => {
    expect(init(sub(13, 2), true).effects).toEqual([{ t: 'say', line: 'explain', vars: VARS }]);
  });
  test('sub가 아니거나 범위 밖이면 init이 던진다', () => {
    expect(() => take.init({ kind: 'build', n: 3 }, { interaction: 'drag' })).toThrow(/sub 문제/);
    expect(() => take.init(sub(13, 5), { interaction: 'drag' })).toThrow(/받아내림/); // 낱개 3개로 5개를 덜 수 없다
    expect(() => take.init(sub(13, 10), { interaction: 'drag' })).toThrow(/범위/);
    expect(() => take.init({ kind: 'sub', a: 13, b: 2, diff: 10, choices: [] }, { interaction: 'drag' })).toThrow(/차/);
  });
  test('탭 미지원', () => {
    expect(take.supportsTap).toBe(false);
  });
});

describe('강으로 덜기', () => {
  test('낱개를 강으로 옮기면 countTick 열둘, 하나 더 → 열하나 다음 ask', () => {
    const s1 = run(fresh(), dropAt('a2', 'rv0'));
    expect(s1.effects).toEqual([
      { t: 'snap', pieceId: 'a2', slot: 'rv0' },
      { t: 'say', line: 'countTick', vars: { ...VARS, k: 12 } },
    ]);
    expect(s1.phase).toBe('manipulate');
    const s2 = run(fresh(), dropAt('a2', 'rv0'), { t: 'effectsConsumed' }, dropAt('a1', 'rv1'));
    expect(s2.effects).toEqual([
      { t: 'snap', pieceId: 'a1', slot: 'rv1' },
      { t: 'say', line: 'countTick', vars: { ...VARS, k: 11 } },
      { t: 'say', line: 'ask', vars: VARS },
    ]);
    expect(s2.phase).toBe('ask');
  });
  test('강의 낱개를 틀로 되돌리면 소리 없이 snap만, 다시 덜면 countTick 열둘', () => {
    const away = run(fresh(), dropAt('a2', 'rv0'), { t: 'effectsConsumed' });
    const back = run(away, dropAt('a2', 'f5'));
    expect(back.effects).toEqual([{ t: 'snap', pieceId: 'a2', slot: 'f5' }]);
    expect(countdownK(back.pieces)).toBe(13);
    const again = run(back, { t: 'effectsConsumed' }, dropAt('a2', 'rv1'));
    expect(again.effects).toEqual([
      { t: 'snap', pieceId: 'a2', slot: 'rv1' },
      { t: 'say', line: 'countTick', vars: { ...VARS, k: 12 } },
    ]);
  });
  test('틀 안 옮기기·강 안 옮기기도 소리가 없다', () => {
    const s = run(fresh(), dropAt('a2', 'rv0'), { t: 'effectsConsumed' }, dropAt('a2', 'rv1'), { t: 'effectsConsumed' }, dropAt('a0', 'f9'));
    expect(s.effects).toEqual([{ t: 'snap', pieceId: 'a0', slot: 'f9' }]);
    const r = run(fresh(), dropAt('a2', 'rv0'), { t: 'effectsConsumed' }, dropAt('a2', 'rv1'));
    expect(r.effects).toEqual([{ t: 'snap', pieceId: 'a2', slot: 'rv1' }]);
  });
  test('틀 밖에 놓으면 원래 slot 그대로 + return 효과(slot이 null이 되지 않음)', () => {
    const s = run(fresh(), { t: 'drop', pieceId: 'a1', at: { x: 20, y: 20 } });
    expect(s.effects).toEqual([{ t: 'return', pieceId: 'a1' }]);
    expect(slotOf(s, 'a1')).toBe('f1');
    const inRv = run(fresh(), dropAt('a2', 'rv0'), { t: 'drop', pieceId: 'a2', at: { x: -9, y: -9 } });
    expect(slotOf(inRv, 'a2')).toBe('rv0');
  });
  test('다 찬 강 위에 놓으면(ask) 무시한다: slot 그대로', () => {
    const full = run(fresh(), dropAt('a2', 'rv0'), dropAt('a1', 'rv1'));
    const s = run(full, { t: 'drop', pieceId: 'a0', at: centerOf('rv0') });
    expect(s).toBe(full);
    expect(slotOf(s, 'a0')).toBe('f0');
  });
  test('찬 강 칸 위에 놓으면 이웃한 빈 칸에 들어가 두 블록이 겹치지 않는다', () => {
    const s = run(fresh(), dropAt('a2', 'rv0'), { t: 'effectsConsumed' }, { t: 'drop', pieceId: 'a1', at: { x: 7, y: 0 } });
    expect(slotOf(s, 'a1')).toBe('rv1');
    expect(slotOf(s, 'a2')).toBe('rv0');
  });
  test('막대는 끌 수 없다(fixed), tap은 같은 state', () => {
    const s = init();
    expect(take.reduce(s, { t: 'drop', pieceId: 'r0', at: centerOf('rv0') })).toBe(s);
    expect(take.reduce(s, { t: 'tap', pieceId: 'r0' })).toBe(s);
    expect(take.reduce(s, { t: 'drop', pieceId: 'nope', at: { x: 0, y: 0 } })).toBe(s);
    expect(take.reduce(s, { t: 'submit' })).toBe(s);
  });
  test('explain이면 강이 차도 소리 없이 manipulate에 머문다', () => {
    const s = run(init(sub(13, 2), true), { t: 'effectsConsumed' }, dropAt('a2', 'rv0'), dropAt('a1', 'rv1'));
    expect(s.phase).toBe('manipulate');
    expect(says(s)).toEqual([]);
  });
});

describe('답과 도움: 같이 세기 순서', () => {
  test('틀 안에서 낱개를 옮겨도 같이 세기 강조는 칸 순서(f0, f1, …)를 따른다', () => {
    const s0 = fresh(sub(15, 2)); // 막대 r0, 낱개 a0..a4 = f0..f4
    const s = run(s0, dropAt('a0', 'f8'), dropAt('a4', 'rv0'), dropAt('a3', 'rv1'), { t: 'effectsConsumed' });
    expect(s.phase).toBe('ask');
    const w = run(s, { t: 'answer', value: 12 });
    const ct = w.effects.find((e) => e.t === 'countTogether');
    expect(ct).toEqual({ t: 'countTogether', spoken: ['열', '열하나', '열둘', '열셋'], highlight: ['r0', 'a1', 'a2', 'a0'] }); // a0은 f8로 옮겨서 마지막
  });
});

describe('답과 도움', () => {
  const asked = () => run(fresh(), dropAt('a2', 'rv0'), dropAt('a1', 'rv1'), { t: 'effectsConsumed' });
  test('정답 11 → showEquation {a:13,b:2,diff:11}', () => {
    const s = run(asked(), { t: 'answer', value: 11 });
    expect(s.phase).toBe('feedback');
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: VARS }]);
  });
  test('오답 → help + 같이 세기 [열, 열하나], 도움이 끝나면 다시 ask', () => {
    const s = run(asked(), { t: 'answer', value: 12 });
    expect(s.phase).toBe('helping');
    expect(s.effects[0]).toEqual({ t: 'say', line: 'help', vars: VARS });
    expect(s.effects[1]).toEqual({ t: 'countTogether', spoken: ['열', '열하나'], highlight: ['r0', 'a0'] });
    const back = run(s, { t: 'helpDone' });
    expect(back.phase).toBe('ask');
    expect(back.effects.at(-1)).toEqual({ t: 'say', line: 'ask', vars: VARS });
    expect(run(back, { t: 'effectsConsumed' }, { t: 'answer', value: 11 }).result).toEqual({ correct: true, clean: false });
  });
});

describe('pieces(state)', () => {
  test('강의 조각에만 takenAway:true', () => {
    const s = run(fresh(), dropAt('a2', 'rv0'));
    const ps = take.pieces(s);
    expect(ps.filter((p) => p.takenAway).map((p) => p.id)).toEqual(['a2']);
    expect(ps.find((p) => p.id === 'a0')?.takenAway).toBeUndefined();
    expect(ps.find((p) => p.id === 'r0')?.takenAway).toBeUndefined();
    const back = run(s, dropAt('a2', 'f4'));
    expect(take.pieces(back).some((p) => p.takenAway)).toBe(false);
  });
});

describe('ten-frame-take 10 - 3', () => {
  const t3 = sub(10, 3);
  const v = { a: 10, b: 3, diff: 7 };
  const i = () => tenTake.init(t3, { interaction: 'drag' }) as RiverState;
  const go = (s: RiverState, ...as: Action[]) => as.reduce((st, a) => tenTake.reduce(st, a) as RiverState, s);
  test('틀 10칸이 다 찬 낱개, 막대 없음, 강 칸 3개, intro', () => {
    const s = i();
    const ps = tenTake.pieces(s);
    expect(ps.filter((p) => p.kind === 'rod')).toHaveLength(0);
    expect(ps.map((p) => p.slot)).toEqual(Array.from({ length: 10 }, (_, k) => 'f' + String(k)));
    expect(tenTake.slots(s).filter((x) => x.zone === 'river')).toHaveLength(3);
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars: v }]);
  });
  test('3개 덜면 ask, 같이 세기는 하나…일곱', () => {
    let s = go(i(), { t: 'effectsConsumed' });
    for (const [id, slot] of [['a9', 'rv0'], ['a8', 'rv1'], ['a7', 'rv2']] as const) s = go(s, { t: 'drop', pieceId: id, at: tenTake.slots(s).find((x) => x.id === slot)!.center }, { t: 'effectsConsumed' });
    expect(s.phase).toBe('ask');
    const w = go(s, { t: 'answer', value: 6 });
    expect(w.effects.find((e) => e.t === 'countTogether')).toEqual({
      t: 'countTogether',
      spoken: ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱'],
      highlight: ['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'],
    });
  });
  test('10에서만 시작한다(a=10 아닌 문제는 거부)', () => {
    expect(() => tenTake.init(sub(13, 2), { interaction: 'drag' })).toThrow(/10/);
  });
});

describe('lineVars', () => {
  test('lineVars(13-2): countTick k ∈ {11, 12}, ask·equation·help', () => {
    const l = take.lineVars(sub(13, 2), { explain: false });
    expect(l.filter((e) => e.line === 'countTick').map((e) => e.vars['k'])).toEqual([12, 11]);
    expect(l.map((e) => e.line)).toEqual(['intro', 'countTick', 'countTick', 'ask', 'equation', 'help']);
    expect(l.every((e) => e.vars['a'] === 13 && e.vars['b'] === 2 && e.vars['diff'] === 11)).toBe(true);
    expect(take.lineVars(sub(13, 2), { explain: true }).map((e) => e.line)).toEqual(['explain']);
  });
  test('sub가 아니면 던진다', () => {
    expect(() => take.lineVars({ kind: 'build', n: 3 }, { explain: false })).toThrow(/sub 문제/);
  });
});

describe('부품', () => {
  const unit = (id: string, slot: string | null): PieceView => ({ id, kind: 'unit', slot, home: { x: 0, y: 0 }, fixed: false });
  test('riverSlots(7): 5칸씩 두 줄, 중심 (7 + i % 5, floor(i / 5))', () => {
    const s = riverSlots(7);
    expect(s.map((x) => x.id)).toEqual(['rv0', 'rv1', 'rv2', 'rv3', 'rv4', 'rv5', 'rv6']);
    expect(s[6]).toEqual({ id: 'rv6', center: { x: 8, y: 1 }, zone: 'river' });
  });
  test('inRiver · withTaken · countdownK', () => {
    const ps: PieceView[] = [unit('a', 'f0'), unit('b', 'rv0'), unit('c', null), { id: 'r0', kind: 'rod', slot: null, home: { x: -2, y: 0.5 }, fixed: true }];
    expect(ps.map(inRiver)).toEqual([false, true, false, false]);
    expect(withTaken(ps).map((p) => p.takenAway === true)).toEqual([false, true, false, false]);
    expect(countdownK(ps)).toBe(12); // 막대 10 + 낱개 둘(강 밖)
  });
  test('moveOnSlots: 실패하면 같은 pieces 배열과 return', () => {
    const ps = [unit('a', 'f0')];
    const r = moveOnSlots(ps, riverSlots(2), 'a', { x: 99, y: 99 });
    expect(r.pieces).toBe(ps);
    expect(r.effect).toEqual({ t: 'return', pieceId: 'a' });
  });
});
