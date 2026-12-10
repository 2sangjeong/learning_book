import { describe, expect, test } from 'vitest';
import type { Effect, PieceView } from '../../../src/logic/activities/contract.js';
import { breakTen, breakTenSlots, type BreakTenState } from '../../../src/logic/activities/breakTen.js';
import { inRiver } from '../../../src/logic/activities/riverCore.js';
import type { Problem, SubProblem } from '../../../src/logic/problem.js';

const sub = (a: number, b: number): SubProblem => {
  const diff = a - b;
  return { kind: 'sub', a, b, diff, choices: [diff - 1, diff, diff + 1], tensChoices: [0, 1, 2, 3].filter((t) => t !== Math.floor(diff / 10) + 5), onesChoices: [(diff + 1) % 10, diff % 10, (diff + 2) % 10] };
};
const init = (a: number, b: number, explain = false): BreakTenState => breakTen.init(sub(a, b), { interaction: 'drag', explain });
const eat = (s: BreakTenState): BreakTenState => breakTen.reduce(s, { t: 'effectsConsumed' });
const center = (b: number, id: string): { x: number; y: number } => {
  const c = breakTenSlots(b).find((s) => s.id === id)?.center;
  if (c === undefined) throw new Error(id);
  return c;
};
const piece = (s: BreakTenState, id: string): PieceView => {
  const p = s.pieces.find((x) => x.id === id);
  if (p === undefined) throw new Error(id);
  return p;
};
const drop = (s: BreakTenState, id: string, slot: string): BreakTenState => breakTen.reduce(s, { t: 'drop', pieceId: id, at: center(s.problem.b, slot) });
const tap = (s: BreakTenState, id: string): BreakTenState => breakTen.reduce(s, { t: 'tap', pieceId: id });
const units = (s: BreakTenState): PieceView[] => s.pieces.filter((p) => p.kind === 'unit');
const rods = (s: BreakTenState): PieceView[] => s.pieces.filter((p) => p.kind === 'rod');
const total = (s: BreakTenState): number => rods(s).length * 10 + units(s).length;
const says = (e: Effect[], line: string): Effect[] => e.filter((x) => x.t === 'say' && x.line === line);

/** 풀린 낱개까지 모두 강에 넣어 가득 채운다: 강 밖 낱개를 강 칸 순서대로 하나씩 옮긴다. */
const fillRiver = (s0: BreakTenState): BreakTenState => {
  let s = s0;
  for (let i = 0; i < s.problem.b; i++) {
    const p = units(s).findLast((u) => !inRiver(u));
    if (p === undefined) throw new Error('강 밖 낱개 없음');
    s = eat(drop(s, p.id, `rv${i}`));
  }
  return s;
};

describe('breakTen 처음 배치', () => {
  test('23-5: 막대 2, f에 낱개 3, g 비어 있음, 강 5칸', () => {
    const s = init(23, 5);
    expect(rods(s).map((p) => [p.id, p.fixed, p.slot])).toEqual([['r0', true, null], ['r1', true, null]]);
    expect(units(s).map((p) => [p.id, p.slot, p.fixed, p.added])).toEqual([['a0', 'f0', false, undefined], ['a1', 'f1', false, undefined], ['a2', 'f2', false, undefined]]);
    const slots = breakTen.slots(s);
    expect(slots).toHaveLength(25);
    expect(slots.filter((x) => x.id.startsWith('g'))[0]?.center).toEqual({ x: 0, y: 2.5 });
    expect(slots.filter((x) => x.zone === 'river').map((x) => x.id)).toEqual(['rv0', 'rv1', 'rv2', 'rv3', 'rv4']);
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars: { a: 23, b: 5, diff: 18, tens: 1, ones: 8 } }]);
    expect(s.unbundled).toBe(false);
  });
  test('sub가 아니거나 범위 밖(받아내림 없음·a<11·a>30·자리 선택지 없음)이면 던진다', () => {
    expect(() => breakTen.init({ kind: 'count', n: 3, choices: [3, 4, 5] } as Problem, { interaction: 'drag' })).toThrow();
    expect(() => init(28, 3)).toThrow(); // 낱개 8 ≥ 3: 받아내림 없음
    expect(() => init(10, 3)).toThrow(); // a < 11
    expect(() => init(31, 5)).toThrow(); // a > 30
    expect(() => breakTen.init({ ...sub(23, 5), tensChoices: undefined }, { interaction: 'drag' })).toThrow();
  });
});

describe('breakTen 막대 풀기', () => {
  test('처음부터 막대를 누르면 풀린다: 막대 1, g0..g9에 u0..u9(from = 막대 줄), unbundle 효과, 소리 없음', () => {
    const s0 = eat(init(23, 5));
    const s = tap(s0, 'r0');
    expect(rods(s).map((p) => p.id)).toEqual(['r1']);
    const us = units(s).filter((p) => p.id.startsWith('u'));
    expect(us.map((p) => p.slot)).toEqual(Array.from({ length: 10 }, (_, i) => `g${i}`));
    const rod = piece(s0, 'r0');
    expect(us.map((p) => p.from)).toEqual(Array.from({ length: 10 }, (_, i) => ({ x: rod.home.x, y: rod.home.y - 4.5 + i })));
    expect(us.every((p) => !p.fixed)).toBe(true);
    expect(s.effects).toEqual([{ t: 'unbundle', rodId: 'r0', pieceIds: us.map((p) => p.id) }]);
    expect(s.unbundled).toBe(true);
    expect(total(s)).toBe(23);
  });
  test('두 번째 풀기는 같은 state(문제당 한 번)', () => {
    const s = tap(eat(init(23, 5)), 'r0');
    expect(tap(s, 'r1')).toBe(s);
  });
  test('막대가 아닌 조각·없는 조각 누르기, 묻는 단계에서 누르기는 같은 state', () => {
    const s = init(23, 5);
    expect(tap(s, 'a0')).toBe(s);
    expect(tap(s, 'nope')).toBe(s);
    const ask = fillRiver(tap(eat(s), 'r0'));
    expect(ask.phase).toBe('ask');
    expect(tap(ask, 'r1')).toBe(ask);
  });
  test('막대는 끌어 놓을 수 없다(fixed)', () => {
    const s = init(23, 5);
    expect(breakTen.reduce(s, { t: 'drop', pieceId: 'r0', at: center(5, 'rv0') })).toBe(s);
  });
  test('f의 낱개 2개를 g로 옮긴 뒤 풀면 새 낱개는 빈 칸(g의 남은 칸 → f)에만 들어가고 전체 수가 보존된다', () => {
    let s = eat(init(23, 5));
    s = eat(drop(s, 'a0', 'g0'));
    s = eat(drop(s, 'a1', 'g1'));
    s = tap(s, 'r0');
    const us = units(s).filter((p) => p.id.startsWith('u'));
    expect(us.map((p) => p.slot)).toEqual(['g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'f0', 'f1']);
    const slotIds = s.pieces.flatMap((p) => (p.slot === null ? [] : [p.slot]));
    expect(new Set(slotIds).size).toBe(slotIds.length);
    expect(total(s)).toBe(23);
    expect(piece(s, 'a0').slot).toBe('g0');
    expect(piece(s, 'a2').slot).toBe('f2');
  });
});

describe('breakTen 덜기와 안내', () => {
  test('낱개 3을 다 덜고(스물둘, 스물하나, 스물) 나면 needUnbundle + 막대 highlight 한 번', () => {
    let s = eat(init(23, 5));
    const seen: Effect[] = [];
    for (const [i, id] of ['a2', 'a1', 'a0'].entries()) {
      s = drop(s, id, `rv${i}`);
      seen.push(...s.effects);
      s = eat(s);
    }
    const ticks = seen.flatMap((e) => (e.t === 'say' && e.line === 'countTick' ? [e.vars['k']] : []));
    expect(ticks).toEqual([22, 21, 20]);
    expect(says(seen, 'needUnbundle')).toHaveLength(1);
    const need = seen.findIndex((e) => e.t === 'say' && e.line === 'needUnbundle');
    expect(seen[need + 1]).toEqual({ t: 'highlight', ids: ['r0', 'r1'] });
    // 되돌렸다가 다시 덜어도 두 번 말하지 않는다
    s = eat(drop(s, 'a0', 'f0'));
    s = drop(s, 'a0', 'rv2');
    expect(says(s.effects, 'needUnbundle')).toEqual([]);
    expect(says(s.effects, 'countTick')).toHaveLength(1);
  });
  test('되돌리기(강 → 틀)와 틀 사이 옮기기는 snap만 낸다', () => {
    let s = eat(drop(eat(init(23, 5)), 'a0', 'rv0'));
    s = drop(s, 'a0', 'f4');
    expect(s.effects).toEqual([{ t: 'snap', pieceId: 'a0', slot: 'f4' }]);
    s = drop(eat(s), 'a1', 'g0');
    expect(s.effects).toEqual([{ t: 'snap', pieceId: 'a1', slot: 'g0' }]);
  });
  test('20-3: intro 다음 needUnbundle(틀의 낱개 0) + 막대 highlight, 이후 덜어도 다시 말하지 않는다', () => {
    const s = init(20, 3);
    expect(s.effects.map((e) => (e.t === 'say' ? e.line : e.t))).toEqual(['intro', 'needUnbundle', 'highlight']);
    expect(s.effects[2]).toEqual({ t: 'highlight', ids: ['r0', 'r1'] });
    const u = tap(eat(s), 'r0');
    expect(rods(u)).toHaveLength(1);
    expect(units(u).map((p) => p.slot)).toEqual(Array.from({ length: 10 }, (_, i) => `g${i}`));
    const d = drop(eat(u), 'u0', 'rv0');
    expect(says(d.effects, 'needUnbundle')).toEqual([]);
    expect(says(d.effects, 'countTick')).toEqual([{ t: 'say', line: 'countTick', vars: expect.objectContaining({ k: 19 }) }]);
  });
  test('낱개가 남아 있으면(23-5 처음) needUnbundle을 말하지 않는다', () => {
    expect(says(init(23, 5).effects, 'needUnbundle')).toEqual([]);
  });
});

describe('breakTen 다 덜고 묻기', () => {
  const full = (a: number, b: number): BreakTenState => fillRiver(tap(eat(init(a, b)), 'r0'));
  test('5개를 다 덜면 강 밖 낱개가 f0부터 모이고(snap) askParts, 정답 {1,8} → showEquation', () => {
    let s = eat(tap(eat(init(23, 5)), 'r0'));
    for (const [i, id] of ['a2', 'a1', 'a0', 'u0'].entries()) s = eat(drop(s, id, `rv${i}`));
    s = drop(s, 'u1', 'rv4');
    expect(s.phase).toBe('ask');
    const outside = units(s).filter((p) => !inRiver(p));
    expect(outside.map((p) => p.id)).toEqual(['u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9']);
    expect(outside.map((p) => p.slot)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7']);
    const names = s.effects.map((e) => (e.t === 'say' ? e.line : e.t));
    expect(names).toEqual(['snap', 'countTick', ...Array<string>(8).fill('snap'), 'askParts']);
    expect(s.effects.at(-1)).toEqual({ t: 'say', line: 'askParts', vars: { a: 23, b: 5, diff: 18, tens: 1, ones: 8 } });
    expect(total(s)).toBe(23);
    const r = breakTen.reduce(eat(s), { t: 'answer', value: { tens: 1, ones: 8 } });
    expect(r.phase).toBe('feedback');
    expect(r.result).toEqual({ correct: true, clean: true });
    expect(r.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: { a: 23, b: 5, diff: 18, tens: 1, ones: 8 } }]);
  });
  test('이미 f0…에 있는 낱개는 움직이지 않고 g의 낱개만 이어서 모인다(snap은 옮겨진 것만)', () => {
    let s = eat(tap(eat(init(13, 5)), 'r0')); // 낱개 a0..a2(f0..f2) + 풀린 u0..u9(g0..g9)
    for (let i = 0; i < 4; i++) s = eat(drop(s, `u${9 - i}`, `rv${i}`));
    s = drop(s, 'u5', 'rv4');
    expect(units(s).filter((p) => !inRiver(p)).map((p) => [p.id, p.slot])).toEqual([['a0', 'f0'], ['a1', 'f1'], ['a2', 'f2'], ['u0', 'f3'], ['u1', 'f4'], ['u2', 'f5'], ['u3', 'f6'], ['u4', 'f7']]);
    const snaps = s.effects.flatMap((e) => (e.t === 'snap' ? [e.pieceId] : []));
    expect(snaps).toEqual(['u5', 'u0', 'u1', 'u2', 'u3', 'u4']);
  });
  test('13-5: 막대가 하나도 안 남고 답은 {tens:0, ones:8}', () => {
    const s = full(13, 5);
    expect(rods(s)).toEqual([]);
    expect(breakTen.reduce(s, { t: 'answer', value: { tens: 0, ones: 8 } }).result).toEqual({ correct: true, clean: true });
    expect(breakTen.reduce(s, { t: 'answer', value: { tens: 1, ones: 3 } }).phase).toBe('helping');
  });
  test('오답 {2,8} → help + 강 밖을 막대부터 같이 세기, 다시 묻고, 다시 맞혀도 clean:false', () => {
    const ask = eat(full(23, 5));
    const w = breakTen.reduce(ask, { t: 'answer', value: { tens: 2, ones: 8 } });
    expect(w.phase).toBe('helping');
    expect(w.helpUsed).toBe(true);
    expect(w.effects.map((e) => e.t)).toEqual(['say', 'countTogether']);
    const ct = w.effects[1] as Extract<Effect, { t: 'countTogether' }>;
    expect(ct.spoken).toEqual(['열', '열하나', '열둘', '열셋', '열넷', '열다섯', '열여섯', '열일곱', '열여덟']);
    expect(ct.highlight[0]).toBe('r1');
    expect(ct.highlight).toHaveLength(9);
    const back = breakTen.reduce(eat(w), { t: 'helpDone' });
    expect(back.phase).toBe('ask');
    expect(back.effects).toEqual([{ t: 'say', line: 'askParts', vars: { a: 23, b: 5, diff: 18, tens: 1, ones: 8 } }]);
    const r = breakTen.reduce(eat(back), { t: 'answer', value: { tens: 1, ones: 8 } });
    expect(r.result).toEqual({ correct: true, clean: false });
  });
  test('오답 같이 세기는 낱개를 칸 순서(f 다음 g)로 센다: f0의 낱개를 f9로 옮겨도 강조가 뛰지 않는다', () => {
    let s = eat(drop(eat(init(13, 5)), 'a0', 'f9')); // 낱개 a0(f9), a1(f1), a2(f2)
    s = eat(tap(s, 'r0')); // 풀린 u0..u9 = g0..g9
    for (let i = 0; i < 4; i++) s = eat(drop(s, `u${9 - i}`, `rv${i}`));
    s = eat(drop(s, 'u5', 'rv4'));
    expect(s.phase).toBe('ask');
    const w = breakTen.reduce(s, { t: 'answer', value: { tens: 1, ones: 3 } });
    const ct = w.effects.find((e) => e.t === 'countTogether') as Extract<Effect, { t: 'countTogether' }>;
    expect(ct.highlight).toEqual(['a1', 'a2', 'a0', 'u0', 'u1', 'u2', 'u3', 'u4']); // 모은 뒤 칸 f0…f7 순서
    expect(ct.highlight.map((id) => piece(w, id).slot)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7']);
    expect(ct.spoken).toEqual(['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟']); // 말하는 수는 그대로
  });
  test('차를 숫자로 답해도 맞다(판정은 judgeAnswer 그대로)', () => {
    expect(breakTen.reduce(eat(full(23, 5)), { t: 'answer', value: 18 }).phase).toBe('feedback');
    expect(breakTen.reduce(eat(full(23, 5)), { t: 'answer', value: 17 }).phase).toBe('helping');
  });
});

describe('breakTen explain', () => {
  test('intro는 explain 하나, countTick·needUnbundle·ask 없음, 다 덜면 모으기만 하고 manipulate에 머문다', () => {
    const s0 = init(20, 3, true);
    expect(s0.effects).toEqual([{ t: 'say', line: 'explain', vars: { a: 20, b: 3, diff: 17, tens: 1, ones: 7 } }]);
    let s = tap(eat(s0), 'r0');
    expect(s.effects.map((e) => e.t)).toEqual(['unbundle']);
    s = eat(s);
    const all: Effect[] = [];
    for (let i = 0; i < 3; i++) {
      s = drop(s, `u${9 - i}`, `rv${i}`);
      all.push(...s.effects);
      s = eat(s);
    }
    expect(all.filter((e) => e.t === 'say')).toEqual([]);
    expect(s.phase).toBe('manipulate');
    expect(units(s).filter((p) => !inRiver(p)).map((p) => p.slot)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    expect(all.filter((e) => e.t === 'snap').length).toBeGreaterThan(3);
  });
});

describe('breakTen lineVars·pieces', () => {
  test('lineVars: 일반은 intro, countTick(k = 18..22), needUnbundle, askParts, equation, help / explain은 explain 하나', () => {
    const l = breakTen.lineVars(sub(23, 5), { explain: false });
    expect(l.map((x) => x.line)).toEqual(['intro', 'countTick', 'countTick', 'countTick', 'countTick', 'countTick', 'needUnbundle', 'askParts', 'equation', 'help']);
    expect(l.filter((x) => x.line === 'countTick').map((x) => x.vars['k'])).toEqual([22, 21, 20, 19, 18]);
    expect(l[0]?.vars).toEqual({ a: 23, b: 5, diff: 18, tens: 1, ones: 8 });
    expect(breakTen.lineVars(sub(23, 5), { explain: true }).map((x) => x.line)).toEqual(['explain']);
    expect(() => breakTen.lineVars({ kind: 'count', n: 3, choices: [3, 4, 5] } as Problem, { explain: false })).toThrow();
  });
  test('pieces: 강의 조각에는 takenAway가 붙는다', () => {
    const s = drop(eat(init(23, 5)), 'a0', 'rv0');
    expect(breakTen.pieces(s).find((p) => p.id === 'a0')?.takenAway).toBe(true);
    expect(breakTen.pieces(s).find((p) => p.id === 'a1')?.takenAway).toBeUndefined();
  });
  test('없는 칸·강 밖에 놓으면 원래 칸에 남고 return', () => {
    const s = eat(init(23, 5));
    const r = breakTen.reduce(s, { t: 'drop', pieceId: 'a0', at: { x: 50, y: 50 } });
    expect(piece(r, 'a0').slot).toBe('f0');
    expect(r.effects).toEqual([{ t: 'return', pieceId: 'a0' }]);
  });
  test('submit·autoPlace는 무시한다', () => {
    const s = init(23, 5);
    expect(breakTen.reduce(s, { t: 'submit' })).toBe(s);
    expect(breakTen.reduce(s, { t: 'autoPlace' })).toBe(s);
  });
});
