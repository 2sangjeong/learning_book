import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action } from '../../../src/logic/activities/contract.js';
import type { PlateState } from '../../../src/logic/activities/plateCore.js';
import type { Problem } from '../../../src/logic/problem.js';

const def = activities['make-groups'];
if (def === undefined) throw new Error('make-groups가 등록되지 않았다');
const p12: Problem = { kind: 'groups', k: 4, m: 3, n: 12, answer: 3, choices: [2, 3, 4] };
const vars = { n: 12, k: 4, m: 3 };
const init = (p: Problem = p12) => def.init(p, { interaction: 'drag' }) as PlateState;
const run = (s: PlateState, ...as: Action[]) => as.reduce((st, a) => def.reduce(st, a) as PlateState, s);
const consumed = (s: PlateState) => run(s, { t: 'effectsConsumed' });
const fresh = (p: Problem = p12) => consumed(init(p));
const centerOf = (s: PlateState, slot: string) => {
  const c = def.slots(s).find((x) => x.id === slot)?.center;
  if (c === undefined) throw new Error('없는 칸: ' + slot);
  return c;
};
/** 더미의 다음 낱개를 접시 i의 빈 칸 하나에 놓는다. */
const put = (s: PlateState, plate: number, cell: number): PlateState => {
  const piece = def.pieces(s).find((p) => p.slot === null && !p.fixed);
  if (piece === undefined) throw new Error('더미가 비었다');
  return run(s, { t: 'drop', pieceId: piece.id, at: centerOf(s, 'p' + plate + 's' + cell) });
};
const fillPlate = (s: PlateState, plate: number, k = 4): PlateState => {
  let st = s;
  for (let j = 0; j < k; j++) st = put(st, plate, j);
  return st;
};
const toAsk = () => fillPlate(fillPlate(fillPlate(fresh(), 0), 1), 2);

describe('init', () => {
  test('접시 0(4칸) 하나 + 더미 12, intro vars {n:12,k:4,m:3}', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(ps).toHaveLength(12);
    expect(ps.every((p) => p.slot === null && !p.fixed && p.kind === 'unit')).toBe(true);
    expect(ps[0]?.home).toEqual({ x: 0, y: 4.2 });
    expect(ps[11]?.home).toEqual({ x: 4, y: 5.2 });
    expect(def.slots(s).map((x) => x.id)).toEqual(['p0s0', 'p0s1', 'p0s2', 'p0s3']);
    expect(def.plates?.(s)).toEqual([{ id: 'plate:0', center: { x: 0, y: 0 }, radius: 2.2, tone: 'open', showSlots: true }]);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars }]);
  });
  test('groups가 아닌 문제나 범위 밖 문제는 거부', () => {
    expect(() => def.init({ kind: 'build', n: 3 }, { interaction: 'drag' })).toThrow(/groups 문제/);
    expect(() => def.init({ kind: 'groups', k: 6, m: 2, n: 12, answer: 2, choices: [] }, { interaction: 'drag' })).toThrow(/범위/);
    expect(() => def.init({ kind: 'groups', k: 4, m: 3, n: 11, answer: 3, choices: [] }, { interaction: 'drag' })).toThrow(/범위/);
  });
  test('탭 미지원, 다 했어요 버튼 없음', () => {
    expect(def.supportsTap).toBe(false);
    expect(def.submits).toBeUndefined();
    const s = init();
    expect(run(s, { t: 'tap', pieceId: 'u0' })).toBe(s);
    expect(run(s, { t: 'submit' })).toBe(s);
  });
});

describe('접시에 담기', () => {
  test('빈 칸 가까이 놓으면 붙는다(snap), 칸 밖에 놓으면 더미 제자리로(return)', () => {
    const s = put(fresh(), 0, 0);
    expect(s.effects).toEqual([{ t: 'snap', pieceId: 'u0', slot: 'p0s0' }]);
    const away = run(consumed(s), { t: 'drop', pieceId: 'u1', at: { x: 30, y: 30 } });
    expect(away.effects).toEqual([{ t: 'return', pieceId: 'u1' }]);
    expect(def.pieces(away).find((p) => p.id === 'u1')?.slot).toBeNull();
  });
  test('접시가 4개로 차면 블록이 고정되고 원판이 done, 접시 1이 새로 생긴다', () => {
    const s = fillPlate(fresh(), 0);
    expect(def.pieces(s).filter((p) => p.fixed).map((p) => p.slot)).toEqual(['p0s0', 'p0s1', 'p0s2', 'p0s3']);
    expect(def.plates?.(s).map((v) => [v.id, v.tone])).toEqual([
      ['plate:0', 'done'],
      ['plate:1', 'open'],
    ]);
    expect(def.slots(s)).toHaveLength(8);
    expect(s.phase).toBe('manipulate');
    expect(s.effects.some((e) => e.t === 'say')).toBe(false); // 찬 접시는 말 없이 색만 바뀐다
  });
  test('덜 찬 접시에는 다음 접시가 생기지 않는다', () => {
    const s = put(put(put(fresh(), 0, 0), 0, 1), 0, 2);
    expect(def.slots(s)).toHaveLength(4);
    expect(def.plates?.(s)).toHaveLength(1);
  });
  test('마지막 접시(m개째)가 차면 접시는 더 생기지 않는다', () => {
    const s = toAsk();
    expect(def.plates?.(s).map((v) => v.tone)).toEqual(['done', 'done', 'done']);
    expect(def.slots(s)).toHaveLength(12);
  });
  test('찬 접시의 블록 끌기는 같은 state(고정), 덜 찬 접시의 블록은 더미로 되돌린다', () => {
    const s = put(fillPlate(fresh(), 0), 1, 0);
    const lockedDrop = def.reduce(s, { t: 'drop', pieceId: 'u0', at: { x: 30, y: 30 } });
    expect(lockedDrop).toBe(s);
    expect(def.reduce(s, { t: 'drop', pieceId: 'u0', at: centerOf(s, 'p1s1') })).toBe(s);
    const back = run(consumed(s), { t: 'drop', pieceId: 'u4', at: { x: 30, y: 30 } });
    expect(def.pieces(back).find((p) => p.id === 'u4')?.slot).toBeNull();
    expect(back.effects).toEqual([{ t: 'return', pieceId: 'u4' }]);
    const moved = run(consumed(s), { t: 'drop', pieceId: 'u4', at: centerOf(s, 'p1s2') });
    expect(def.pieces(moved).find((p) => p.id === 'u4')?.slot).toBe('p1s2');
  });
  test('없는 조각 drop과 ask·done에서의 drop은 같은 state', () => {
    const s = fresh();
    expect(def.reduce(s, { t: 'drop', pieceId: 'nope', at: { x: 0, y: 0 } })).toBe(s);
    const ask = toAsk();
    expect(def.reduce(ask, { t: 'drop', pieceId: 'u0', at: { x: 30, y: 30 } })).toBe(ask);
  });
});

describe('묻기와 도움', () => {
  test('더미가 비면 phase ask, say ask {n,k,m}', () => {
    const s = toAsk();
    expect(s.phase).toBe('ask');
    expect(s.effects).toContainEqual({ t: 'say', line: 'ask', vars });
  });
  test('정답 3 → 식 보여 주기 {n:12,k:4,m:3}, clean', () => {
    const s = run(consumed(toAsk()), { t: 'answer', value: 3 });
    expect(s.phase).toBe('feedback');
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars }]);
  });
  test('오답 → help + plate:0..2를 한 묶음·두 묶음·세 묶음, 도움 뒤 ask로 돌아가고 clean=false', () => {
    const s = run(consumed(toAsk()), { t: 'answer', value: 4 });
    expect(s.phase).toBe('helping');
    expect(s.effects).toEqual([
      { t: 'say', line: 'help', vars },
      { t: 'countTogether', spoken: ['한 묶음', '두 묶음', '세 묶음'], highlight: ['plate:0', 'plate:1', 'plate:2'], groupStarts: [1, 2] },
    ]);
    const back = run(consumed(s), { t: 'helpDone' });
    expect(back.phase).toBe('ask');
    expect(back.effects).toEqual([{ t: 'say', line: 'ask', vars }]);
    const done = run(consumed(back), { t: 'answer', value: 3 });
    expect(done.result).toEqual({ correct: true, clean: false });
  });
  test('조작 중의 answer·helpDone은 같은 state', () => {
    const s = fresh();
    expect(def.reduce(s, { t: 'answer', value: 3 })).toBe(s);
    expect(def.reduce(s, { t: 'helpDone' })).toBe(s);
  });
  test('effectsConsumed: feedback → done', () => {
    const s = run(run(consumed(toAsk()), { t: 'answer', value: 3 }), { t: 'effectsConsumed' });
    expect(s.phase).toBe('done');
  });
});

describe('lineVars', () => {
  test('intro·ask·equation·help, vars {n,k,m}', () => {
    expect(def.lineVars(p12, { explain: false })).toEqual(['intro', 'ask', 'equation', 'help'].map((line) => ({ line, vars })));
  });
  test('groups가 아니면 던진다', () => {
    expect(() => def.lineVars({ kind: 'build', n: 3 }, { explain: false })).toThrow(/groups 문제/);
  });
});
