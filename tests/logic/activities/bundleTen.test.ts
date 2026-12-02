import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import { rodHome, type BundleTenState } from '../../../src/logic/activities/bundleTen.js';
import type { Problem } from '../../../src/logic/problem.js';

const def = activities['bundle-ten'];
if (def === undefined) throw new Error('bundle-ten이 등록되지 않았다');
const bundleOf = (n: number): Problem => ({
  kind: 'bundle',
  n,
  tens: Math.floor(n / 10),
  ones: n % 10,
  tensChoices: [Math.floor(n / 10) - 1, Math.floor(n / 10), Math.floor(n / 10) + 1],
  onesChoices: [n % 10, (n % 10) + 1, (n % 10) + 2],
});
const init = (n = 23, explain = false) => def.init(bundleOf(n), { interaction: 'drag', explain }) as BundleTenState;
const run = (s: BundleTenState, ...as: Action[]) => as.reduce((st, a) => def.reduce(st, a) as BundleTenState, s);
const centerOf = (id: string) => def.slots(init()).find((x) => x.id === id)!.center;
const dropAt = (pieceId: string, slot: string): Action => ({ t: 'drop', pieceId, at: centerOf(slot) });
const consumed = (s: BundleTenState) => run(s, { t: 'effectsConsumed' });
/** 낱개 l[from..from+9]를 틀 칸 f0..f9에 차례로 놓는다 */
const fillFrame = (s: BundleTenState, from = 0) => run(s, ...Array.from({ length: 10 }, (_, i) => dropAt('l' + (from + i), 'f' + i)));
const toAsk = (n = 23) => {
  let s = fillFrame(consumed(init(n)));
  if (n >= 20) s = fillFrame(s, 10);
  return s;
};
const countOf = (s: BundleTenState, kind: 'unit' | 'rod') => def.pieces(s).filter((p) => p.kind === kind);
const vars = (n: number) => ({ n, tens: Math.floor(n / 10), ones: n % 10 });

describe('init', () => {
  test('n=23: 낱개 23개(모두 움직일 수 있음), 틀 10칸, 막대 없음, intro 말풍선', () => {
    const s = init();
    expect(countOf(s, 'unit')).toHaveLength(23);
    expect(def.pieces(s).every((p) => !p.fixed && p.slot === null)).toBe(true);
    expect(countOf(s, 'rod')).toHaveLength(0);
    expect(def.slots(s)).toHaveLength(10);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars: vars(23) }]);
  });
  test('bundle이 아니거나 10 미만·39 초과면 거부', () => {
    expect(() => def.init({ kind: 'build', n: 23 }, { interaction: 'drag' })).toThrow(/bundle 문제/);
    expect(() => def.init(bundleOf(9), { interaction: 'drag' })).toThrow(/10..39/);
    expect(() => def.init(bundleOf(40), { interaction: 'drag' })).toThrow(/10..39/);
  });
  test('탭 미지원', () => {
    expect(def.supportsTap).toBe(false);
    const s = init();
    expect(run(s, { t: 'tap', pieceId: 'l0' })).toBe(s);
    expect(run(s, { t: 'submit' })).toBe(s);
  });
  test('낱개 홈은 서로 다른 자리이고 틀(x 0..4)과 겹치지 않는다', () => {
    const homes = def.pieces(init(29)).map((p) => `${p.home.x},${p.home.y}`);
    expect(new Set(homes).size).toBe(29);
    expect(def.pieces(init(29)).every((p) => p.home.x >= 6.5)).toBe(true);
  });
  test('막대 홈은 막대마다 다르고 틀 왼쪽이다', () => {
    expect(rodHome(0)).toEqual({ x: -2, y: 0.5 });
    expect(rodHome(1).x).toBeLessThan(rodHome(0).x);
    expect(rodHome(1).y).toBe(rodHome(0).y);
  });
});

describe('묶기', () => {
  test('n=23: 첫 10개를 채우면 bundle 효과(r0), 막대 1·낱개 13, 틀이 비고 계속 manipulate', () => {
    const s = fillFrame(consumed(init()));
    const bundle = s.effects.find((e): e is Extract<Effect, { t: 'bundle' }> => e.t === 'bundle');
    expect(bundle?.pieceIds).toEqual(Array.from({ length: 10 }, (_, i) => 'l' + i));
    expect(bundle?.rodId).toBe('r0');
    expect(s.phase).toBe('manipulate');
    expect(countOf(s, 'rod').map((r) => r.id)).toEqual(['r0']);
    expect(countOf(s, 'unit')).toHaveLength(13);
    expect(def.pieces(s).every((p) => p.slot === null)).toBe(true);
    expect(s.effects.map((e) => e.t)).toEqual(['snap', 'snap', 'snap', 'snap', 'snap', 'snap', 'snap', 'snap', 'snap', 'snap', 'bundle']);
    expect(countOf(s, 'rod')[0]?.home).toEqual(rodHome(0));
  });
  test('n=23: 20번 놓으면 bundle 2회, 막대 2·낱개 3이 낱개 자리로 정렬되고 askParts', () => {
    const s = toAsk(23);
    expect(s.effects.filter((e) => e.t === 'bundle').map((e) => (e as { rodId: string }).rodId)).toEqual(['r0', 'r1']);
    expect(countOf(s, 'rod').map((r) => r.id)).toEqual(['r0', 'r1']);
    expect(countOf(s, 'rod')[1]?.home).toEqual(rodHome(1));
    const ones = countOf(s, 'unit');
    expect(ones.map((u) => u.id)).toEqual(['l20', 'l21', 'l22']);
    expect(ones.map((u) => u.home)).toEqual([
      { x: 6.5, y: 0 },
      { x: 7.5, y: 0 },
      { x: 8.5, y: 0 },
    ]);
    expect(s.phase).toBe('ask');
    expect(s.effects.at(-1)).toEqual({ t: 'say', line: 'askParts', vars: vars(23) });
  });
  test('낱개 홈의 칸이 흩어져 있어도(앞쪽 낱개를 먼저 놓지 않아도) 남은 것이 앞으로 정렬된다', () => {
    const ids = Array.from({ length: 23 }, (_, i) => 'l' + (22 - i)); // 뒤쪽 것부터 20개를 놓는다
    let s = consumed(init());
    ids.slice(0, 10).forEach((id, i) => (s = run(s, dropAt(id, 'f' + i))));
    ids.slice(10, 20).forEach((id, i) => (s = run(s, dropAt(id, 'f' + i))));
    expect(s.phase).toBe('ask');
    expect(countOf(s, 'unit').map((u) => u.id)).toEqual(['l0', 'l1', 'l2']);
    expect(countOf(s, 'unit')[0]?.home).toEqual({ x: 6.5, y: 0 });
  });
  test('n=14: 첫 묶음 뒤 낱개 4개 < 10이라 바로 ask', () => {
    const s = toAsk(14);
    expect(countOf(s, 'rod')).toHaveLength(1);
    expect(countOf(s, 'unit')).toHaveLength(4);
    expect(s.phase).toBe('ask');
  });
  test('n=20: 두 번째 묶음 뒤 낱개 0개로 ask', () => {
    const s = toAsk(20);
    expect(countOf(s, 'unit')).toHaveLength(0);
    expect(s.phase).toBe('ask');
    expect(run(consumed(s), { t: 'answer', value: { tens: 2, ones: 0 } }).result).toEqual({ correct: true, clean: true });
  });
  test('틀에 놓은 낱개를 멀리 끌어내면 칸이 비워지고 return 효과', () => {
    const s = run(consumed(init()), dropAt('l0', 'f0'), { t: 'drop', pieceId: 'l0', at: { x: 20, y: 20 } });
    expect(s.effects).toEqual([
      { t: 'snap', pieceId: 'l0', slot: 'f0' },
      { t: 'return', pieceId: 'l0' },
    ]);
    expect(def.pieces(s).find((p) => p.id === 'l0')?.slot).toBeNull();
    expect(run(consumed(s), dropAt('l1', 'f0')).effects).toEqual([{ t: 'snap', pieceId: 'l1', slot: 'f0' }]);
  });
  test('없는 조각 drop, manipulate 중 answer·helpDone·빈 effectsConsumed는 같은 state 객체', () => {
    const s = consumed(init());
    expect(def.reduce(s, { t: 'drop', pieceId: 'nope', at: { x: 0, y: 0 } })).toBe(s);
    expect(def.reduce(s, { t: 'answer', value: { tens: 2, ones: 3 } })).toBe(s);
    expect(def.reduce(s, { t: 'helpDone' })).toBe(s);
    expect(def.reduce(s, { t: 'effectsConsumed' })).toBe(s);
  });
  test('ask 이후 drop은 무시', () => {
    const s = toAsk();
    expect(def.reduce(s, { t: 'drop', pieceId: 'l20', at: centerOf('f0') })).toBe(s);
  });
});

describe('ask 이후', () => {
  test('{tens:2, ones:3} 정답 → clean, showEquation 후 effectsConsumed로 done', () => {
    let s = run(consumed(toAsk()), { t: 'answer', value: { tens: 2, ones: 3 } });
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.phase).toBe('feedback');
    expect(s.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: vars(23) }]);
    s = run(s, { t: 'effectsConsumed' });
    expect(s.phase).toBe('done');
  });
  test('{tens:3, ones:2} → helping, 같이 세기 spoken [열,스물,스물하나,스물둘,스물셋], 다시 맞히면 clean:false', () => {
    let s = run(consumed(toAsk()), { t: 'answer', value: { tens: 3, ones: 2 } });
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.result).toBeNull();
    const ct = s.effects.find((e): e is Extract<Effect, { t: 'countTogether' }> => e.t === 'countTogether');
    expect(ct?.spoken).toEqual(['열', '스물', '스물하나', '스물둘', '스물셋']);
    expect(ct?.highlight).toEqual(['r0', 'r1', 'l20', 'l21', 'l22']);
    expect(s.effects).toContainEqual({ t: 'say', line: 'help', vars: vars(23) });
    expect(def.reduce(s, { t: 'answer', value: { tens: 2, ones: 3 } })).toBe(s); // helping 중 answer 무시
    s = run(s, { t: 'helpDone' });
    expect(s.phase).toBe('ask');
    expect(s.effects.at(-1)).toEqual({ t: 'say', line: 'askParts', vars: vars(23) });
    s = run(s, { t: 'answer', value: { tens: 2, ones: 3 } });
    expect(s.result).toEqual({ correct: true, clean: false });
  });
  test('막대만 맞거나 낱개만 맞아도 오답, 숫자 하나만 오면 오답', () => {
    for (const value of [{ tens: 2, ones: 4 }, { tens: 1, ones: 3 }, 23] as const) {
      expect(run(consumed(toAsk()), { t: 'answer', value }).phase).toBe('helping');
    }
  });
  test('n=14: 같이 세기는 열, 열하나…열넷', () => {
    const s = run(consumed(toAsk(14)), { t: 'answer', value: { tens: 1, ones: 3 } });
    const ct = s.effects.find((e): e is Extract<Effect, { t: 'countTogether' }> => e.t === 'countTogether');
    expect(ct?.spoken).toEqual(['열', '열하나', '열둘', '열셋', '열넷']);
  });
});

describe('explain', () => {
  test('explain 모드는 explain 말풍선으로 시작하고, 모두 묶어도 manipulate, answer는 무시', () => {
    const s0 = init(23, true);
    expect(s0.effects).toEqual([{ t: 'say', line: 'explain', vars: vars(23) }]);
    let s = fillFrame(consumed(s0));
    s = fillFrame(s, 10);
    expect(s.phase).toBe('manipulate');
    expect(s.effects.filter((e) => e.t === 'bundle')).toHaveLength(2);
    expect(countOf(s, 'rod')).toHaveLength(2);
    expect(countOf(s, 'unit').map((u) => u.home.x)).toEqual([6.5, 7.5, 8.5]); // 낱개 정렬은 explain에서도 된다
    expect(s.effects.some((e) => e.t === 'say')).toBe(false);
    expect(def.reduce(s, { t: 'answer', value: { tens: 2, ones: 3 } })).toBe(s);
  });
});

describe('registry', () => {
  test('bundle-ten이 등록되어 있다', () => {
    expect(def.type).toBe('bundle-ten');
    expect(activities['place-value-build']).toBeUndefined();
  });
});
