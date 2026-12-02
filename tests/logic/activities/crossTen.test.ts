import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import type { CrossTenState } from '../../../src/logic/activities/crossTen.js';
import { rodHome } from '../../../src/logic/activities/frame.js';
import type { Problem } from '../../../src/logic/problem.js';
import { enumerateSpace } from '../../../src/logic/generators/space.js';
import { steps } from '../../fixtures/steps.js';

const def = activities['cross-ten'];
if (def === undefined) throw new Error('cross-ten이 등록되지 않았다');
const addOf = (a: number, b: number, places = true): Problem => {
  const sum = a + b;
  const tens = Math.floor(sum / 10);
  const ones = sum % 10;
  return {
    kind: 'add',
    a,
    b,
    sum,
    choices: [sum - 1, sum, sum + 1],
    ...(places ? { tensChoices: [tens - 1, tens, tens + 1], onesChoices: [ones, ones + 1, ones + 2] } : {}),
  };
};
const init = (a = 17, b = 8, explain = false) => def.init(addOf(a, b), { interaction: 'drag', explain }) as CrossTenState;
const run = (s: CrossTenState, ...as: Action[]) => as.reduce((st, x) => def.reduce(st, x) as CrossTenState, s);
const centerOf = (id: string) => def.slots(init()).find((x) => x.id === id)!.center;
const dropAt = (pieceId: string, slot: string): Action => ({ t: 'drop', pieceId, at: centerOf(slot) });
const consumed = (s: CrossTenState) => run(s, { t: 'effectsConsumed' });
/** 낱개 l[from..to-1]를 틀의 빈 칸에 차례로 놓는다. 시작 칸은 start */
const place = (s: CrossTenState, from: number, to: number, start: number) =>
  run(s, ...Array.from({ length: to - from }, (_, i) => dropAt('l' + (from + i), 'f' + (start + i))));
const vars = (a: number, b: number) => ({ a, b, sum: a + b, tens: Math.floor((a + b) / 10), ones: (a + b) % 10 });
const countOf = (s: CrossTenState, kind: 'unit' | 'rod') => def.pieces(s).filter((p) => p.kind === kind);
/** 17+8: l0..l2를 f7..f9에 → 묶음. 이어서 l3..l7을 f0..f4에 → ask */
const toAsk1708 = () => place(place(consumed(init()), 0, 3, 7), 3, 8, 0);

describe('init', () => {
  test('17+8: 막대 1개(고정)와 틀 f0..f6의 낱개 7개(고정), 낱개 8개(움직일 수 있음), intro 말풍선', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(countOf(s, 'rod').map((r) => [r.id, r.fixed, r.slot, r.home])).toEqual([['r0', true, null, rodHome(0)]]);
    const fixedUnits = countOf(s, 'unit').filter((u) => u.fixed);
    expect(fixedUnits.map((u) => u.slot)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    const loose = countOf(s, 'unit').filter((u) => !u.fixed);
    expect(loose).toHaveLength(8);
    expect(loose.every((u) => u.slot === null)).toBe(true);
    expect(new Set(loose.map((u) => `${u.home.x},${u.home.y}`)).size).toBe(8);
    expect(loose.every((u) => u.home.x >= 6.5)).toBe(true);
    expect(ps).toHaveLength(16);
    expect(def.slots(s)).toHaveLength(10);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars: vars(17, 8) }]);
  });
  test('22+8: 막대 2개와 낱개 2개가 틀에 있다', () => {
    const s = init(22, 8);
    expect(countOf(s, 'rod').map((r) => r.id)).toEqual(['r0', 'r1']);
    expect(countOf(s, 'rod')[1]?.home).toEqual(rodHome(1));
    expect(countOf(s, 'unit').filter((u) => u.fixed)).toHaveLength(2);
  });
  test('add가 아니거나, 10을 넘기지 않거나, 낱개가 없거나, 자리 선택지가 없으면 거부', () => {
    expect(() => def.init({ kind: 'build', n: 23 }, { interaction: 'drag' })).toThrow(/add 문제/);
    expect(() => def.init(addOf(7, 8), { interaction: 'drag' })).toThrow(/11..38|조건/);
    expect(() => def.init(addOf(11, 8), { interaction: 'drag' })).toThrow(/조건/); // 1+8 < 10
    expect(() => def.init(addOf(20, 9), { interaction: 'drag' })).toThrow(/조건/);
    expect(() => def.init(addOf(17, 8, false), { interaction: 'drag' })).toThrow(/자리/);
    expect(() => def.init(addOf(37, 8), { interaction: 'drag' })).toThrow(/조건/); // 합 45 > 39
  });
  test('탭 미지원', () => {
    expect(def.supportsTap).toBe(false);
    const s = init();
    expect(run(s, { t: 'tap', pieceId: 'l0' })).toBe(s);
    expect(run(s, { t: 'submit' })).toBe(s);
  });
});

describe('묶기와 이어 놓기', () => {
  test('17+8: 3개를 놓아 틀이 차면 bundle(r1, 칸 순서대로 a0..a6,l0..l2), 막대 2·남은 낱개 5, 틀 비움, 아직 manipulate', () => {
    const s = place(consumed(init()), 0, 3, 7);
    const bundle = s.effects.find((e): e is Extract<Effect, { t: 'bundle' }> => e.t === 'bundle');
    expect(bundle?.pieceIds).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'l0', 'l1', 'l2']);
    expect(bundle?.rodId).toBe('r1');
    expect(s.effects.map((e) => e.t)).toEqual(['snap', 'snap', 'snap', 'bundle']);
    expect(countOf(s, 'rod').map((r) => r.id)).toEqual(['r0', 'r1']);
    expect(countOf(s, 'rod')[1]?.home).toEqual(rodHome(1));
    expect(countOf(s, 'unit').map((u) => u.id)).toEqual(['l3', 'l4', 'l5', 'l6', 'l7']);
    expect(def.pieces(s).every((p) => p.slot === null)).toBe(true);
    expect(s.phase).toBe('manipulate');
  });
  test('17+8: 남은 5개를 더 놓으면 askParts, 막대 2·낱개 5가 틀에 보인다', () => {
    const s = toAsk1708();
    expect(s.phase).toBe('ask');
    expect(s.effects.filter((e) => e.t === 'bundle')).toHaveLength(1);
    expect(s.effects.at(-1)).toEqual({ t: 'say', line: 'askParts', vars: vars(17, 8) });
    expect(countOf(s, 'unit').map((u) => u.slot)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4']);
  });
  test('22+8: 8개로 틀이 차면 막대 3개, 남은 낱개 0개라 바로 askParts', () => {
    const s = place(consumed(init(22, 8)), 0, 8, 2);
    expect(countOf(s, 'rod').map((r) => r.id)).toEqual(['r0', 'r1', 'r2']);
    expect(countOf(s, 'unit')).toHaveLength(0);
    expect(s.phase).toBe('ask');
    expect(s.effects.at(-1)).toEqual({ t: 'say', line: 'askParts', vars: vars(22, 8) });
  });
  test('22+8: 결과 {3,0} 정답, 식 vars는 tens 3·ones 0', () => {
    const s = run(consumed(place(consumed(init(22, 8)), 0, 8, 2)), { t: 'answer', value: { tens: 3, ones: 0 } });
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: { a: 22, b: 8, sum: 30, tens: 3, ones: 0 } }]);
  });
  test('틀에 놓은 낱개를 멀리 끌어내면 칸이 비고 return, 고정된 조각(막대·처음 낱개)은 움직이지 않는다', () => {
    const s = run(consumed(init()), dropAt('l0', 'f7'), { t: 'drop', pieceId: 'l0', at: { x: 20, y: 20 } });
    expect(s.effects).toEqual([
      { t: 'snap', pieceId: 'l0', slot: 'f7' },
      { t: 'return', pieceId: 'l0' },
    ]);
    expect(def.pieces(s).find((p) => p.id === 'l0')?.slot).toBeNull();
    const t = consumed(init());
    expect(def.reduce(t, dropAt('a0', 'f9'))).toBe(t);
    expect(def.reduce(t, { t: 'drop', pieceId: 'r0', at: centerOf('f9') })).toBe(t);
  });
  test('이미 찬 칸에 놓으면 다른 빈 칸 또는 return(칸은 하나에 한 조각)', () => {
    const s = run(consumed(init()), { t: 'drop', pieceId: 'l0', at: centerOf('f0') }); // f0은 처음 낱개가 차지
    const slot = def.pieces(s).find((p) => p.id === 'l0')?.slot;
    expect(slot === null || slot === 'f7').toBe(true);
    expect(def.pieces(s).filter((p) => p.slot === 'f0')).toHaveLength(1);
  });
  test('없는 조각 drop, manipulate 중 answer·helpDone·빈 effectsConsumed는 같은 state 객체', () => {
    const s = consumed(init());
    expect(def.reduce(s, { t: 'drop', pieceId: 'nope', at: { x: 0, y: 0 } })).toBe(s);
    expect(def.reduce(s, { t: 'answer', value: { tens: 2, ones: 5 } })).toBe(s);
    expect(def.reduce(s, { t: 'helpDone' })).toBe(s);
    expect(def.reduce(s, { t: 'effectsConsumed' })).toBe(s);
  });
  test('ask 이후 drop은 무시', () => {
    const s = toAsk1708();
    expect(def.reduce(s, { t: 'drop', pieceId: 'l0', at: centerOf('f9') })).toBe(s);
  });
});

describe('ask 이후', () => {
  test('{tens:2, ones:5} 정답 → clean, showEquation vars {a:17,b:8,sum:25,tens:2,ones:5} 후 effectsConsumed로 done', () => {
    let s = run(consumed(toAsk1708()), { t: 'answer', value: { tens: 2, ones: 5 } });
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.phase).toBe('feedback');
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: { a: 17, b: 8, sum: 25, tens: 2, ones: 5 } }]);
    s = run(s, { t: 'effectsConsumed' });
    expect(s.phase).toBe('done');
  });
  test('{tens:1, ones:15} 오답 → helping, 같이 세기 [열,스물,스물하나,…,스물다섯], 다시 맞히면 clean:false', () => {
    let s = run(consumed(toAsk1708()), { t: 'answer', value: { tens: 1, ones: 15 } });
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.result).toBeNull();
    const ct = s.effects.find((e): e is Extract<Effect, { t: 'countTogether' }> => e.t === 'countTogether');
    expect(ct?.spoken).toEqual(['열', '스물', '스물하나', '스물둘', '스물셋', '스물넷', '스물다섯']);
    expect(ct?.highlight).toEqual(['r0', 'r1', 'l3', 'l4', 'l5', 'l6', 'l7']);
    expect(s.effects).toContainEqual({ t: 'say', line: 'help', vars: vars(17, 8) });
    expect(def.reduce(s, { t: 'answer', value: { tens: 2, ones: 5 } })).toBe(s); // helping 중 answer 무시
    s = run(s, { t: 'helpDone' });
    expect(s.phase).toBe('ask');
    expect(s.effects.at(-1)).toEqual({ t: 'say', line: 'askParts', vars: vars(17, 8) });
    s = run(s, { t: 'answer', value: { tens: 2, ones: 5 } });
    expect(s.result).toEqual({ correct: true, clean: false });
  });
  test('막대만 맞거나 낱개만 맞아도 오답', () => {
    for (const value of [{ tens: 2, ones: 6 }, { tens: 1, ones: 5 }] as const) {
      expect(run(consumed(toAsk1708()), { t: 'answer', value }).phase).toBe('helping');
    }
  });
});

describe('문제 공간 전체', () => {
  test('math.b2.s3의 모든 (a, b): 낱개를 빈 칸에 차례로 놓으면 askParts가 되고 {⌊합/10⌋, 합 mod 10}이 정답', () => {
    const space = enumerateSpace('cross-ten', steps.b2s3.generator);
    expect(space.length).toBeGreaterThan(0);
    for (const seed of space) {
      if (seed.kind !== 'add') throw new Error('kind');
      let s = consumed(init(seed.a, seed.b));
      for (let i = 0; i < seed.b; i++) {
        const used = new Set(def.pieces(s).flatMap((p) => (p.slot === null ? [] : [p.slot])));
        const free = def.slots(s).find((c) => !used.has(c.id))!;
        s = run(s, { t: 'drop', pieceId: 'l' + i, at: free.center });
      }
      expect(s.phase, `${seed.a}+${seed.b}`).toBe('ask');
      const done = run(consumed(s), { t: 'answer', value: { tens: Math.floor(seed.sum / 10), ones: seed.sum % 10 } });
      expect(done.result, `${seed.a}+${seed.b}`).toEqual({ correct: true, clean: true });
    }
  });
});

describe('explain', () => {
  test('explain 모드는 explain 말풍선으로 시작하고, 다 놓아도 manipulate, answer는 무시, 묶기는 된다', () => {
    const s0 = init(17, 8, true);
    expect(s0.effects).toEqual([{ t: 'say', line: 'explain', vars: vars(17, 8) }]);
    const s = place(place(consumed(s0), 0, 3, 7), 3, 8, 0);
    expect(s.phase).toBe('manipulate');
    expect(s.effects.filter((e) => e.t === 'bundle')).toHaveLength(1);
    expect(countOf(s, 'rod')).toHaveLength(2);
    expect(s.effects.some((e) => e.t === 'say')).toBe(false);
    expect(def.reduce(s, { t: 'answer', value: { tens: 2, ones: 5 } })).toBe(s);
  });
});

describe('registry', () => {
  test('cross-ten이 등록되어 있다', () => {
    expect(def.type).toBe('cross-ten');
    expect(activities['to-equation']).toBeUndefined();
  });
});
