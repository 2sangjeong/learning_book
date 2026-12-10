import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action } from '../../../src/logic/activities/contract.js';
import type { PlateState } from '../../../src/logic/activities/plateCore.js';
import type { Problem } from '../../../src/logic/problem.js';

const def = activities['times-of'];
if (def === undefined) throw new Error('times-of가 등록되지 않았다');
const p12: Problem = { kind: 'groups', k: 4, m: 3, n: 12, answer: 3, choices: [2, 3, 4] };
const vars = { n: 12, k: 4, m: 3 };
const init = (p: Problem = p12) => def.init(p, { interaction: 'drag' }) as PlateState;
const run = (s: PlateState, ...as: Action[]) => as.reduce((st, a) => def.reduce(st, a) as PlateState, s);
const consumed = (s: PlateState) => run(s, { t: 'effectsConsumed' });
const fresh = () => consumed(init());
const centerOf = (s: PlateState, slot: string) => {
  const c = def.slots(s).find((x) => x.id === slot)?.center;
  if (c === undefined) throw new Error('없는 칸: ' + slot);
  return c;
};
const put = (s: PlateState, plate: number, cell: number): PlateState => {
  const piece = def.pieces(s).find((p) => p.slot === null && !p.fixed);
  if (piece === undefined) throw new Error('더미가 비었다');
  return run(s, { t: 'drop', pieceId: piece.id, at: centerOf(s, 'p' + plate + 's' + cell) });
};
/** 접시 번호마다 낱개 수를 정해 더미에서 차례로 놓는다. */
const lay = (s: PlateState, plan: Array<[plate: number, count: number]>): PlateState => {
  let st = s;
  for (const [plate, count] of plan) for (let j = 0; j < count; j++) st = put(st, plate, j);
  return st;
};
const slotOf = (s: PlateState, id: string) => def.pieces(s).find((p) => p.id === id)?.slot;
const sayLines = (s: PlateState) => s.effects.flatMap((e) => (e.t === 'say' ? [e.line] : []));

describe('init', () => {
  test('기준 접시(고정 4개, reference) + 빈 4칸 접시 5개 + 더미 12(added)', () => {
    const s = init();
    const ps = def.pieces(s);
    const base = ps.filter((p) => p.fixed);
    expect(base.map((p) => p.slot)).toEqual(['ref0', 'ref1', 'ref2', 'ref3']);
    expect(base.every((p) => p.added === undefined)).toBe(true);
    const pile = ps.filter((p) => !p.fixed);
    expect(pile).toHaveLength(12);
    expect(pile.every((p) => p.slot === null && p.added === true)).toBe(true);
    expect(pile[0]?.home).toEqual({ x: 0, y: 4.2 });
    expect(def.slots(s)).toHaveLength(4 + 5 * 4);
    const plates = def.plates?.(s) ?? [];
    expect(plates.map((v) => [v.id, v.tone])).toEqual([
      ['plate:ref', 'reference'],
      ['plate:0', 'open'],
      ['plate:1', 'open'],
      ['plate:2', 'open'],
      ['plate:3', 'open'],
      ['plate:4', 'open'],
    ]);
    expect(plates[0]?.center.x).toBeCloseTo(9.2, 10);
    expect(plates[0]?.center.y).toBeCloseTo(-5.6, 10);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars }]);
  });
  test('groups가 아니거나 범위 밖이면 거부', () => {
    expect(() => def.init({ kind: 'build', n: 3 }, { interaction: 'drag' })).toThrow(/groups 문제/);
    expect(() => def.init({ kind: 'groups', k: 1, m: 4, n: 4, answer: 4, choices: [] }, { interaction: 'drag' })).toThrow(/범위/);
  });
});

describe('접시 채우기', () => {
  test('기준 접시의 블록은 끌 수 없다(같은 state)', () => {
    const s = init();
    expect(def.reduce(s, { t: 'drop', pieceId: 'b0', at: { x: 30, y: 30 } })).toBe(s);
  });
  test('낱개를 기준 접시의 칸 위에 놓아도 붙지 않는다(제자리)', () => {
    const s = run(fresh(), { t: 'drop', pieceId: 'u0', at: centerOf(init(), 'ref0') });
    expect(s.effects).toEqual([{ t: 'return', pieceId: 'u0' }]);
  });
  test('접시 4개가 차면 그 접시의 블록이 고정되고 원판이 done', () => {
    const s = lay(fresh(), [[2, 4]]);
    expect(def.plates?.(s).find((v) => v.id === 'plate:2')?.tone).toBe('done');
    expect(def.pieces(s).filter((p) => p.slot?.startsWith('p2') === true).every((p) => p.fixed)).toBe(true);
    expect(def.pieces(s).filter((p) => p.slot?.startsWith('p2') === true)).toHaveLength(4);
  });
  test('덜 찬 접시의 블록은 다른 덜 찬 접시나 더미로 옮길 수 있다', () => {
    const s = lay(fresh(), [[0, 2]]);
    const toOther = run(consumed(s), { t: 'drop', pieceId: 'u0', at: centerOf(s, 'p3s0') });
    expect(slotOf(toOther, 'u0')).toBe('p3s0');
    const toPile = run(consumed(s), { t: 'drop', pieceId: 'u1', at: { x: 30, y: 30 } });
    expect(slotOf(toPile, 'u1')).toBeNull();
  });
});

describe('접시를 꽉 채워 볼까?', () => {
  test('마지막 낱개를 놓는 그 순간 fillPlates가 한 번 나온다', () => {
    const s = lay(fresh(), [[0, 4], [1, 4], [2, 2], [3, 1]]);
    const last = def.pieces(s).find((p) => p.slot === null && !p.fixed) as { id: string };
    expect(last).toBeDefined();
    const pre = run(consumed(s), { t: 'drop', pieceId: last.id, at: centerOf(s, 'p3s1') });
    expect(pre.phase).toBe('manipulate');
    expect(sayLines(pre)).toEqual(['fillPlates']);
    expect(pre.effects[0]).toEqual({ t: 'snap', pieceId: last.id, slot: 'p3s1' });
  });
  test('덜 찬 접시의 낱개를 다른 덜 찬 접시로 옮겨 모두 차면 ask', () => {
    const s = lay(fresh(), [[0, 4], [1, 4], [2, 2], [3, 2]]);
    expect(s.phase).toBe('manipulate');
    const moved = run(consumed(s), { t: 'drop', pieceId: 'u10', at: centerOf(s, 'p2s2') }, { t: 'drop', pieceId: 'u11', at: centerOf(s, 'p2s3') });
    expect(moved.phase).toBe('ask');
    expect(sayLines(moved)).toEqual(['ask']);
  });
  test('같은 문제에서 fillPlates는 한 번만(다시 더미가 비어도 말하지 않는다)', () => {
    const s = consumed(lay(fresh(), [[0, 4], [1, 4], [2, 2], [3, 2]]));
    const out = run(s, { t: 'drop', pieceId: 'u11', at: { x: 30, y: 30 } }); // 더미로 되돌림
    const back = run(consumed(out), { t: 'drop', pieceId: 'u11', at: centerOf(out, 'p3s1') });
    expect(back.phase).toBe('manipulate');
    expect(sayLines(back)).toEqual([]);
  });
  test('빈 접시는 덜 찬 접시가 아니다: 접시 0·1·4에 담아 채워도 ask', () => {
    const s = lay(fresh(), [[0, 4], [1, 4], [4, 4]]);
    expect(s.phase).toBe('ask');
  });
});

describe('묻기와 도움', () => {
  const askState = () => consumed(lay(fresh(), [[0, 4], [1, 4], [2, 4]]));
  test('모든 블록이 든 접시가 차면 ask {n,k,m}', () => {
    const s = lay(fresh(), [[0, 4], [1, 4], [2, 4]]);
    expect(s.phase).toBe('ask');
    expect(s.effects).toContainEqual({ t: 'say', line: 'ask', vars });
  });
  test('정답 3 → 식 {n:12,k:4,m:3}', () => {
    const s = run(askState(), { t: 'answer', value: 3 });
    expect(s.phase).toBe('feedback');
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars }]);
    expect(s.result).toEqual({ correct: true, clean: true });
  });
  test('오답 → help + 파란 접시 강조 뒤 채운 접시만 하나·둘·셋(파란 접시는 세지 않는다)', () => {
    const s = run(askState(), { t: 'answer', value: 2 });
    expect(s.phase).toBe('helping');
    expect(s.effects).toEqual([
      { t: 'say', line: 'help', vars },
      { t: 'highlight', ids: ['plate:ref'] },
      { t: 'countTogether', spoken: ['하나', '둘', '셋'], highlight: ['plate:0', 'plate:1', 'plate:2'], groupStarts: [1, 2] },
    ]);
    const back = run(consumed(s), { t: 'helpDone' });
    expect(back.phase).toBe('ask');
    expect(back.effects).toEqual([{ t: 'say', line: 'ask', vars }]);
  });
  test('채운 접시가 떨어져 있어도 그 번호대로 센다', () => {
    const s = run(consumed(lay(fresh(), [[1, 4], [3, 4], [4, 4]])), { t: 'answer', value: 4 });
    expect(s.effects.at(-1)).toEqual({ t: 'countTogether', spoken: ['하나', '둘', '셋'], highlight: ['plate:1', 'plate:3', 'plate:4'], groupStarts: [1, 2] });
  });
});

describe('lineVars', () => {
  test('intro·fillPlates·ask·equation·help, vars {n,k,m}', () => {
    expect(def.lineVars(p12, { explain: false })).toEqual(['intro', 'fillPlates', 'ask', 'equation', 'help'].map((line) => ({ line, vars })));
  });
});
