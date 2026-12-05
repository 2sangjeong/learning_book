import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import { pileOf, type CountObjectsState } from '../../../src/logic/activities/countObjects.js';
import { renderLine } from '../../../src/logic/lines.js';
import { TAP_SUPPORTED, type ActivityType, type Problem } from '../../../src/logic/problem.js';
import { steps } from '../../fixtures/steps.js';

const def = activities['count-objects'];
if (def === undefined) throw new Error('count-objects가 등록되지 않았다');
const p7: Problem = { kind: 'count', n: 7, choices: [6, 7, 8] };
const c37: Problem = { kind: 'compare', left: 3, right: 7 };
const c82: Problem = { kind: 'compare', left: 8, right: 2 };
const init = (p: Problem = p7, explain = false, interaction: 'drag' | 'tap' = 'drag') =>
  def.init(p, { interaction, explain }) as CountObjectsState;
const run = (s: CountObjectsState, ...as: Action[]) => as.reduce((st, a) => def.reduce(st, a) as CountObjectsState, s);
const consumed = (s: CountObjectsState) => run(s, { t: 'effectsConsumed' });
const fresh = (p: Problem = p7, explain = false) => consumed(init(p, explain));
const centerOf = (id: string) => def.slots(init()).find((x) => x.id === id)!.center;
const dropAt = (pieceId: string, slot: string): Action => ({ t: 'drop', pieceId, at: centerOf(slot) });
const dropAll = (s: CountObjectsState, n: number) =>
  Array.from({ length: n }).reduce<CountObjectsState>((st, _, i) => run(st, dropAt('c' + i, 'row' + i)), s);
const tapAll = (s: CountObjectsState, n: number) =>
  Array.from({ length: n }).reduce<CountObjectsState>((st, _, i) => run(st, { t: 'tap', pieceId: 'c' + i }), s);
const say = (line: string, vars: Record<string, number>): Effect => ({ t: 'say', line, vars });
const ticks = (s: CountObjectsState) =>
  s.effects.flatMap((e) => (e.t === 'say' && e.line === 'countTick' ? [renderLine(steps.b1s1.lines['countTick']!, e.vars).speech] : []));
const togetherOf = (s: CountObjectsState) => s.effects.find((e): e is Extract<Effect, { t: 'countTogether' }> => e.t === 'countTogether');
const NATIVE = ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

describe('init', () => {
  test('count n=7: 낱개 7개(흩어짐, 칸 밖), 줄 10칸 row0..row9, 말풍선 intro', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(ps).toHaveLength(7);
    expect(ps.every((p) => p.kind === 'unit' && p.slot === null && !p.fixed)).toBe(true);
    expect(ps.map((p) => p.id)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
    expect(def.slots(s).map((x) => x.id)).toEqual(Array.from({ length: 10 }, (_, i) => 'row' + i));
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([say('intro', { n: 7 })]);
  });
  test('낱개의 홈은 서로 겹치지 않고 어느 칸에서도 1.0보다 멀다(제자리에 놓아도 스냅하지 않는다)', () => {
    const ps = def.pieces(init({ kind: 'count', n: 10, choices: [9, 10, 11] }));
    const slots = def.slots(init());
    for (const p of ps) for (const s of slots) expect(Math.hypot(p.home.x - s.center.x, p.home.y - s.center.y)).toBeGreaterThan(1.0);
    for (const a of ps) for (const b of ps) if (a !== b) expect(Math.hypot(a.home.x - b.home.x, a.home.y - b.home.y)).toBeGreaterThan(1.0);
  });
  test('compare 3 vs 7: 두 더미(L0..L2, R0..R6), 칸 없음, 바로 ask', () => {
    const s = init(c37);
    const ps = def.pieces(s);
    expect(ps.filter((p) => p.id.startsWith('L'))).toHaveLength(3);
    expect(ps.filter((p) => p.id.startsWith('R'))).toHaveLength(7);
    expect(ps.every((p) => p.fixed && p.slot === null)).toBe(true);
    expect(Math.max(...ps.filter((p) => p.id.startsWith('L')).map((p) => p.home.x))).toBeLessThan(
      Math.min(...ps.filter((p) => p.id.startsWith('R')).map((p) => p.home.x)),
    );
    expect(def.slots(s)).toEqual([]);
    expect(s.phase).toBe('ask');
    expect(s.effects).toEqual([say('introCompare', { left: 3, right: 7 }), say('askCompare', { left: 3, right: 7 })]);
  });
  test('compare explain: ask로 가지 않는다', () => {
    const s = init(c37, true);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([say('introCompare', { left: 3, right: 7 })]);
    expect(def.reduce(s, { t: 'answer', value: 'right' })).toBe(s);
  });
  test('다른 kind·범위 밖 개수·같은 두 수는 거부', () => {
    expect(() => def.init({ kind: 'build', n: 3 }, { interaction: 'drag' })).toThrow(/count·compare/);
    expect(() => def.init({ kind: 'count', n: 0, choices: [] }, { interaction: 'drag' })).toThrow(/1\.\.10/);
    expect(() => def.init({ kind: 'count', n: 11, choices: [] }, { interaction: 'drag' })).toThrow(/1\.\.10/);
    expect(() => def.init({ kind: 'compare', left: 4, right: 4 }, { interaction: 'drag' })).toThrow(/달라야/);
    expect(() => def.init({ kind: 'compare', left: 0, right: 4 }, { interaction: 'drag' })).toThrow(/1\.\.10/);
  });
});

describe('count n=7 drag', () => {
  test('count n=7 drag: 7번 놓으면 ask, 틱 말은 하나..일곱', () => {
    let s = fresh();
    const spoken: string[] = [];
    for (let i = 0; i < 7; i++) {
      s = consumed(s);
      s = run(s, dropAt('c' + i, 'row' + i));
      expect(s.effects.filter((e) => e.t === 'snap')).toEqual([{ t: 'snap', pieceId: 'c' + i, slot: 'row' + i }]);
      spoken.push(...ticks(s));
      expect(s.phase).toBe(i < 6 ? 'manipulate' : 'ask');
    }
    expect(spoken).toEqual(NATIVE.slice(0, 7));
    expect(s.effects.at(-1)).toEqual(say('ask', { n: 7 }));
    expect(s.effects.filter((e) => e.t === 'say' && e.line === 'countTick').map((e) => (e as { vars: unknown }).vars)).toEqual([{ k: 7, n: 7 }]);
  });
  test('틱은 놓을 때 낱개가 칸에 새로 들어갈 때만, 센 수는 줄에 놓인 개수다', () => {
    let s = fresh();
    s = run(s, dropAt('c0', 'row3'));
    expect(ticks(s)).toEqual(['하나']);
    s = run(consumed(s), dropAt('c0', 'row5')); // 칸만 옮김: 새 틱 없음
    expect(ticks(s)).toEqual([]);
    expect(s.effects.map((e) => e.t)).toEqual(['snap']);
    s = run(consumed(s), { t: 'drop', pieceId: 'c0', at: { x: 20, y: 20 } }); // 줄에서 빼면 0개
    expect(s.effects).toEqual([{ t: 'return', pieceId: 'c0' }]);
    s = run(consumed(s), dropAt('c1', 'row0'));
    expect(ticks(s)).toEqual(['하나']);
  });
  test('멀리 놓으면 return, 칸 위에 놓은 낱개는 가까운 빈 칸으로, 빈 칸이 없으면 return', () => {
    expect(run(fresh(), { t: 'drop', pieceId: 'c0', at: { x: 20, y: 20 } }).effects).toEqual([{ t: 'return', pieceId: 'c0' }]);
    const s = run(fresh(), dropAt('c0', 'row0'), { t: 'drop', pieceId: 'c1', at: centerOf('row0') });
    expect(def.pieces(s).find((p) => p.id === 'c1')?.slot).toBe('row1');
  });
  test('없는 조각·ask 이후의 drop은 같은 state 객체', () => {
    const s = init();
    expect(def.reduce(s, { t: 'drop', pieceId: 'nope', at: centerOf('row0') })).toBe(s);
    const asked = dropAll(fresh(), 7);
    expect(def.reduce(asked, dropAt('c0', 'row9'))).toBe(asked);
  });
  test('compare 조각(fixed)은 drop·tap으로 움직이지 않는다', () => {
    const s = init(c37);
    expect(def.reduce(s, { t: 'drop', pieceId: 'L0', at: { x: 0, y: 0 } })).toBe(s);
    expect(def.reduce(s, { t: 'tap', pieceId: 'L0' })).toBe(s);
  });
});

describe('count n=7 tap', () => {
  test('count n=7 tap: tap 7번 → 같은 결과', () => {
    const viaTap = tapAll(fresh(p7), 7);
    const viaDrop = dropAll(fresh(p7), 7);
    expect(viaTap.phase).toBe('ask');
    expect(def.pieces(viaTap).map((p) => p.slot)).toEqual(['row0', 'row1', 'row2', 'row3', 'row4', 'row5', 'row6']);
    expect(def.pieces(viaTap)).toEqual(def.pieces(viaDrop));
    expect(viaTap.effects).toEqual(viaDrop.effects);
    expect(ticks(viaTap)).toEqual(NATIVE.slice(0, 7));
  });
  test('tap은 누른 블록을 다음 빈 칸으로 보낸다(순서 무관, 이미 놓은 블록·ask 이후는 무시)', () => {
    let s = run(fresh(), { t: 'tap', pieceId: 'c4' });
    expect(def.pieces(s).find((p) => p.id === 'c4')?.slot).toBe('row0');
    expect(s.effects.at(-1)).toEqual({ t: 'snap', pieceId: 'c4', slot: 'row0' });
    expect(def.reduce(s, { t: 'tap', pieceId: 'c4' })).toBe(s);
    s = run(s, { t: 'tap', pieceId: 'c2' });
    expect(def.pieces(s).find((p) => p.id === 'c2')?.slot).toBe('row1');
    const asked = tapAll(fresh(), 7);
    expect(def.reduce(asked, { t: 'tap', pieceId: 'c0' })).toBe(asked);
    expect(def.reduce(s, { t: 'tap', pieceId: 'nope' })).toBe(s);
  });
  test('n=10: 10칸이 모두 차면 ask', () => {
    const s = tapAll(fresh({ kind: 'count', n: 10, choices: [9, 10, 11] }), 10);
    expect(s.phase).toBe('ask');
    expect(ticks(s).at(-1)).toBe('열');
  });
});

describe('count 답', () => {
  test('틀리면 helping + 같이 세기(칸 순서로 하나..일곱), 다시 맞히면 clean:false', () => {
    let s = consumed(tapAll(fresh(), 7));
    s = run(s, { t: 'answer', value: 6 });
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.effects).toEqual([say('help', { n: 7 }), { t: 'countTogether', spoken: NATIVE.slice(0, 7), highlight: ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6'] }]);
    expect(def.reduce(s, { t: 'answer', value: 7 })).toBe(s);
    s = run(s, { t: 'helpDone' });
    expect(s.phase).toBe('ask');
    expect(s.effects.at(-1)).toEqual(say('ask', { n: 7 }));
    s = run(s, { t: 'answer', value: 7 });
    expect(s.result).toEqual({ correct: true, clean: false });
    expect(s.phase).toBe('feedback');
  });
  test('바로 맞히면 clean:true, effectsConsumed로 done', () => {
    let s = run(consumed(tapAll(fresh(), 7)), { t: 'answer', value: 7 });
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.effects).toEqual([]);
    s = run(s, { t: 'effectsConsumed' });
    expect(s.phase).toBe('done');
    expect(def.reduce(s, { t: 'effectsConsumed' })).toBe(s);
  });
  test('같이 세기 하이라이트 순서는 놓은 순서가 아니라 칸 순서', () => {
    const s = run(fresh({ kind: 'count', n: 3, choices: [2, 3, 4] }), { t: 'tap', pieceId: 'c2' }, { t: 'tap', pieceId: 'c0' }, { t: 'tap', pieceId: 'c1' }, { t: 'answer', value: 2 });
    expect(togetherOf(s)?.highlight).toEqual(['c2', 'c0', 'c1']);
  });
  test('explain: 다 놓아도 ask로 가지 않고 answer도 무시', () => {
    const s = run(fresh(p7, true), ...Array.from({ length: 7 }, (_, i): Action => ({ t: 'tap', pieceId: 'c' + i })));
    expect(s.phase).toBe('manipulate');
    expect(s.effects.some((e) => e.t === 'say' && e.line === 'ask')).toBe(false);
    expect(def.reduce(s, { t: 'answer', value: 7 })).toBe(s);
  });
  test('manipulate 중 answer·helpDone·submit은 같은 state 객체', () => {
    const s = fresh();
    expect(def.reduce(s, { t: 'answer', value: 7 })).toBe(s);
    expect(def.reduce(s, { t: 'helpDone' })).toBe(s);
    expect(def.reduce(s, { t: 'submit' })).toBe(s);
    expect(def.reduce(s, { t: 'effectsConsumed' })).toBe(s);
  });
});

describe('compare', () => {
  test('compare 3 vs 7: right 정답; left → 같이 세기 spoken [하나,둘,셋,하나,…,일곱]', () => {
    const ok = run(fresh(c37), { t: 'answer', value: 'right' });
    expect(ok.result).toEqual({ correct: true, clean: true });
    expect(ok.phase).toBe('feedback');
    const s = run(fresh(c37), { t: 'answer', value: 'left' });
    expect(s.phase).toBe('helping');
    expect(s.effects).toEqual([
      say('help', { left: 3, right: 7 }),
      {
        t: 'countTogether',
        spoken: [...NATIVE.slice(0, 3), ...NATIVE.slice(0, 7)],
        highlight: ['L0', 'L1', 'L2', 'R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6'],
      },
    ]);
    const again = run(s, { t: 'helpDone' }, { t: 'answer', value: 'right' });
    expect(again.effects.at(-1)).toEqual(say('askCompare', { left: 3, right: 7 }));
    expect(again.result).toEqual({ correct: true, clean: false });
  });
  test('left가 더 많으면 left가 정답', () => {
    expect(run(fresh(c82), { t: 'answer', value: 'left' }).result).toEqual({ correct: true, clean: true });
    expect(run(fresh(c82), { t: 'answer', value: 'right' }).phase).toBe('helping');
  });
  test('compare에서 숫자 답은 오답으로 같이 세기', () => {
    expect(run(fresh(c37), { t: 'answer', value: 7 }).phase).toBe('helping');
  });
  test('pileOf: 더미 조각 id만 쪽을 돌려준다', () => {
    expect(pileOf('L0')).toBe('left');
    expect(pileOf('R6')).toBe('right');
    expect(pileOf('c0')).toBeNull();
  });
});

describe('registry', () => {
  test('supportsTap === TAP_SUPPORTED.has(type)인 활동은 count-objects뿐', () => {
    const entries = Object.entries(activities) as Array<[ActivityType, NonNullable<(typeof activities)[ActivityType]>]>;
    expect(entries.length).toBeGreaterThanOrEqual(2);
    for (const [type, a] of entries) {
      expect(a.type).toBe(type);
      expect(a.supportsTap).toBe(TAP_SUPPORTED.has(type));
    }
    expect(entries.filter(([, a]) => a.supportsTap).map(([t]) => t)).toEqual(['count-objects']);
  });
});
