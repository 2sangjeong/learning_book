import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect } from '../../../src/logic/activities/contract.js';
import { skipGroupOf, type SkipCountState } from '../../../src/logic/activities/skipCount.js';
import { readNumber } from '../../../src/logic/korean.js';
import type { Problem } from '../../../src/logic/problem.js';

const def = activities['skip-count'];
if (def === undefined) throw new Error('skip-count가 등록되지 않았다');
const p2x3: Problem = { kind: 'groups', k: 2, m: 3, n: 6, answer: 6, choices: [4, 6, 8] };
const p10x3: Problem = { kind: 'groups', k: 10, m: 3, n: 30, answer: 30, choices: [10, 20, 30] };
const init = (p: Problem = p2x3) => def.init(p, { interaction: 'drag' }) as SkipCountState;
const run = (s: SkipCountState, ...as: Action[]) => as.reduce((st, a) => def.reduce(st, a) as SkipCountState, s);
const consumed = (s: SkipCountState) => run(s, { t: 'effectsConsumed' });
const fresh = (p: Problem = p2x3) => consumed(init(p));
/** 접시(또는 막대) g의 블록 하나를 누른다. */
const tapGroup = (s: SkipCountState, g: number): SkipCountState => {
  const piece = def.pieces(s).find((p) => skipGroupOf(p.id) === g);
  if (piece === undefined) throw new Error('없는 묶음: ' + g);
  return consumed(run(s, { t: 'tap', pieceId: piece.id }));
};
const tapEffects = (s: SkipCountState, g: number): Effect[] => {
  const piece = def.pieces(s).find((p) => skipGroupOf(p.id) === g);
  return run(s, { t: 'tap', pieceId: piece?.id ?? '' }).effects;
};
const ticks = (effects: Effect[]) => effects.flatMap((e) => (e.t === 'say' && e.line === 'countTick' ? [e.vars] : []));

describe('init', () => {
  test('2씩 3묶음: 접시 3개에 고정 블록 2개씩, 원판은 모두 찬 접시(done), 더미 없음', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(ps).toHaveLength(6);
    expect(ps.every((p) => p.fixed && p.kind === 'unit' && p.slot !== null)).toBe(true);
    expect(def.plates?.(s).map((v) => [v.id, v.tone])).toEqual([['plate:0', 'done'], ['plate:1', 'done'], ['plate:2', 'done']]);
    expect(def.slots(s)).toHaveLength(6);
    expect(s.phase).toBe('manipulate');
    expect(s.counted).toEqual([]);
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars: { n: 6, k: 2, m: 3 } }]);
  });
  test('10씩 3묶음은 접시 없이 고정 막대 3개(칸·원판 없음)', () => {
    const s = init(p10x3);
    const ps = def.pieces(s);
    expect(ps.map((p) => [p.id, p.kind, p.fixed, p.slot])).toEqual([['r0', 'rod', true, null], ['r1', 'rod', true, null], ['r2', 'rod', true, null]]);
    expect(def.plates?.(s)).toEqual([]);
    expect(def.slots(s)).toEqual([]);
  });
  test('막대 자리는 서로 1.5칸 넘게 떨어진다', () => {
    const xs = def.pieces(init({ kind: 'groups', k: 10, m: 3, n: 30, answer: 30, choices: [] })).map((p) => p.home.x);
    expect(xs[1]! - xs[0]!).toBeGreaterThanOrEqual(1.5);
  });
  test('groups가 아니거나 범위 밖이면 거부(k는 10까지, 곱 30 이하)', () => {
    expect(() => def.init({ kind: 'build', n: 3 }, { interaction: 'drag' })).toThrow(/groups 문제/);
    expect(() => def.init({ kind: 'groups', k: 11, m: 2, n: 22, answer: 22, choices: [] }, { interaction: 'drag' })).toThrow(/범위/);
    expect(() => def.init({ kind: 'groups', k: 4, m: 3, n: 12, answer: 12, choices: [] }, { interaction: 'drag' })).toThrow(/2·5·10/);
    expect(() => def.init({ kind: 'groups', k: 10, m: 4, n: 40, answer: 40, choices: [] }, { interaction: 'drag' })).toThrow(/범위/);
  });
});

describe('센 접시 색 유지(M8.1)', () => {
  const tones = (s: SkipCountState) => def.plates?.(s).map((v) => v.tone);
  test('접시를 누르면 그 접시만 counted, 나머지는 done이고 효과를 소비해도 유지된다', () => {
    const s = tapGroup(fresh(), 1);
    expect(tones(s)).toEqual(['done', 'counted', 'done']);
    expect(tones(consumed(s))).toEqual(['done', 'counted', 'done']);
  });
  test('같은 접시를 또 눌러도 유지되고, 눌린 순서와 상관없이 센 접시만 counted', () => {
    const s = tapGroup(tapGroup(tapGroup(fresh(), 2), 2), 0);
    expect(tones(s)).toEqual(['counted', 'done', 'counted']);
  });
  test('오답 도움을 거쳐도 센 접시 색이 유지된다, 새 문제는 처음 색', () => {
    let s = tapGroup(tapGroup(tapGroup(fresh(), 0), 1), 2);
    s = consumed(run(s, { t: 'answer', value: 4 }));
    expect(tones(s)).toEqual(['counted', 'counted', 'counted']);
    expect(tones(fresh())).toEqual(['done', 'done', 'done']);
  });
  test('10씩은 누른 막대 조각만 counted: true, id·home·fixed는 그대로', () => {
    const before = def.pieces(fresh(p10x3));
    const after = def.pieces(tapGroup(fresh(p10x3), 1));
    expect(after.map((p) => p.counted)).toEqual([undefined, true, undefined]);
    expect(after.map(({ counted: _c, ...rest }) => rest)).toEqual(before);
  });
  test('2씩 접시의 블록 조각에는 counted가 붙지 않는다', () => {
    expect(def.pieces(tapGroup(fresh(), 0)).some((p) => p.counted === true)).toBe(false);
  });
});

describe('접시 누르기(세기)', () => {
  test('접시 1의 블록 tap → countTick {count:2} + 그 접시 강조 plate:1', () => {
    const s = fresh();
    const e = tapEffects(s, 1);
    expect(e).toEqual([
      { t: 'say', line: 'countTick', vars: { n: 6, k: 2, m: 3, count: 2 } },
      { t: 'highlight', ids: ['plate:1'] },
    ]);
    expect(run(s, { t: 'tap', pieceId: def.pieces(s).find((p) => skipGroupOf(p.id) === 1)!.id }).counted).toEqual([1]);
  });
  test('접시 안 어느 블록을 눌러도 같은 접시다', () => {
    const s = fresh();
    const ids = def.pieces(s).filter((p) => skipGroupOf(p.id) === 2).map((p) => p.id);
    expect(ids).toHaveLength(2);
    for (const id of ids) expect(run(s, { t: 'tap', pieceId: id }).counted).toEqual([2]);
  });
  test('같은 접시 두 번 tap → 두 번째는 같은 state(아무 일도 없다)', () => {
    const once = tapGroup(fresh(), 0);
    const piece = def.pieces(once).find((p) => skipGroupOf(p.id) === 0)!;
    expect(def.reduce(once, { t: 'tap', pieceId: piece.id })).toBe(once);
  });
  test('누른 순서대로 누적 합: 접시 2 → 접시 0 → 접시 1이면 둘, 넷, 여섯', () => {
    let s = fresh();
    const said: number[] = [];
    for (const g of [2, 0, 1]) {
      said.push(...ticks(tapEffects(s, g)).map((v) => v['count'] as number));
      s = tapGroup(s, g);
    }
    expect(said).toEqual([2, 4, 6]);
    expect(said.map((c) => readNumber(c, 'native'))).toEqual(['둘', '넷', '여섯']);
    expect(s.counted).toEqual([2, 0, 1]);
  });
  test('순서 상관없이 셋 다 세면 ask(접시마다 센 뒤에야), 정답 6 → showEquation {k:2,m:3,n:6}', () => {
    let s = fresh();
    s = tapGroup(tapGroup(s, 1), 2);
    expect(s.phase).toBe('manipulate');
    const last = run(s, { t: 'tap', pieceId: def.pieces(s).find((p) => skipGroupOf(p.id) === 0)!.id });
    expect(last.phase).toBe('ask');
    expect(last.effects.map((e) => (e.t === 'say' ? e.line : e.t))).toEqual(['countTick', 'highlight', 'ask']);
    const done = run(consumed(last), { t: 'answer', value: 6 });
    expect(done.phase).toBe('feedback');
    expect(done.result).toEqual({ correct: true, clean: true });
    expect(done.effects).toEqual([{ t: 'showEquation', line: 'equation', vars: { n: 6, k: 2, m: 3 } }]);
  });
  test('다 세기 전에는 답을 받지 않고, 고정 블록을 끌어도(drop) 아무 일도 없다', () => {
    const s = fresh();
    expect(def.reduce(s, { t: 'answer', value: 6 })).toBe(s);
    expect(def.reduce(s, { t: 'drop', pieceId: def.pieces(s)[0]!.id, at: { x: 9, y: 9 } })).toBe(s);
    expect(def.reduce(s, { t: 'submit' })).toBe(s);
    expect(def.reduce(s, { t: 'tap', pieceId: 'nope' })).toBe(s);
    expect(def.reduce(s, { t: 'tap', pieceId: 'g7u0' })).toBe(s); // 없는 접시
    expect(def.reduce(s, { t: 'tap', pieceId: 'r0' })).toBe(s); // 이 문제에 없는 막대
  });
  test('ask 단계의 tap은 무시', () => {
    const s = tapGroup(tapGroup(tapGroup(fresh(), 0), 1), 2);
    expect(s.phase).toBe('ask');
    const piece = def.pieces(s)[0]!;
    expect(def.reduce(s, { t: 'tap', pieceId: piece.id })).toBe(s);
  });
});

describe('10씩 막대', () => {
  test('막대 tap마다 열·스물·서른, 막대 자신을 강조', () => {
    let s = fresh(p10x3);
    const words: string[] = [];
    for (const g of [0, 1, 2]) {
      const e = tapEffects(s, g);
      words.push(readNumber(ticks(e)[0]!['count'] as number, 'native'));
      expect(e).toContainEqual({ t: 'highlight', ids: ['r' + g] });
      s = tapGroup(s, g);
    }
    expect(words).toEqual(['열', '스물', '서른']);
    expect(s.phase).toBe('ask');
    expect(run(consumed(s), { t: 'answer', value: 30 }).phase).toBe('feedback');
  });
});

describe('오답 도움', () => {
  const asked = (p: Problem = p2x3): SkipCountState => {
    let s = fresh(p);
    for (let g = 0; g < (p as { m: number }).m; g++) s = tapGroup(s, g);
    return s;
  };
  test('틀린 답 → help 말 + 접시를 하나씩 강조하며 둘·넷·여섯(접시마다 한 낱말)', () => {
    const s = run(asked(), { t: 'answer', value: 4 });
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.effects[0]).toEqual({ t: 'say', line: 'help', vars: { n: 6, k: 2, m: 3 } });
    expect(s.effects[1]).toEqual({
      t: 'countTogether',
      spoken: ['둘', '넷', '여섯'],
      highlight: ['plate:0', 'plate:1', 'plate:2'],
      groupStarts: [1, 2],
    });
  });
  test('막대는 막대 id로 열·스물·서른', () => {
    const s = run(asked(p10x3), { t: 'answer', value: 20 });
    expect(s.effects[1]).toEqual({ t: 'countTogether', spoken: ['열', '스물', '서른'], highlight: ['r0', 'r1', 'r2'], groupStarts: [1, 2] });
  });
  test('helpDone → 다시 ask, 이어서 맞히면 clean이 아니다', () => {
    const s = run(asked(), { t: 'answer', value: 4 }, { t: 'effectsConsumed' }, { t: 'helpDone' });
    expect(s.phase).toBe('ask');
    expect(s.effects).toEqual([{ t: 'say', line: 'ask', vars: { n: 6, k: 2, m: 3 } }]);
    const done = run(consumed(s), { t: 'answer', value: 6 });
    expect(done.result).toEqual({ correct: true, clean: false });
  });
  test('helping이 아닐 때 helpDone은 같은 state', () => {
    const s = fresh();
    expect(def.reduce(s, { t: 'helpDone' })).toBe(s);
  });
});

describe('lineVars', () => {
  test('intro·ask·equation·help + 센 수(k의 배수)마다 countTick', () => {
    const l = def.lineVars(p2x3, { explain: false });
    expect(l.filter((x) => x.line === 'countTick').map((x) => x.vars['count'])).toEqual([2, 4, 6]);
    expect(new Set(l.map((x) => x.line))).toEqual(new Set(['intro', 'countTick', 'ask', 'equation', 'help']));
    expect(def.lineVars(p10x3, { explain: false }).filter((x) => x.line === 'countTick').map((x) => x.vars['count'])).toEqual([10, 20, 30]);
  });
  test('문제 종류가 맞지 않으면 init처럼 던진다', () => {
    expect(() => def.lineVars({ kind: 'build', n: 3 }, { explain: false })).toThrow(/groups 문제/);
  });
});

describe('skipGroupOf', () => {
  test('블록·막대 id에서 묶음 번호, 그 밖은 null', () => {
    expect(skipGroupOf('g2u1')).toBe(2);
    expect(skipGroupOf('r1')).toBe(1);
    expect(skipGroupOf('u3')).toBeNull();
    expect(skipGroupOf('plate:1')).toBeNull();
  });
});
