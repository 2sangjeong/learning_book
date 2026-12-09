import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, BaseState, PieceView, Vec2 } from '../../../src/logic/activities/contract.js';
import type { Problem } from '../../../src/logic/problem.js';
import type { ActivityType } from '../../../src/logic/problem.js';

// Task 31: "이 문제에서 아이가 옮겨서 더하는 낱개"에 added: true. 있던 낱개(fixed)와 막대는 붙이지 않는다.
const add = (a: number, b: number): Problem => ({
  kind: 'add',
  a,
  b,
  sum: a + b,
  choices: [a + b - 1, a + b, a + b + 1],
  tensChoices: [0, 1, 2],
  onesChoices: [1, 2, 3],
});
const cases: Array<[ActivityType, Problem]> = [
  ['ten-frame-fill', { kind: 'fill', a: 3, answer: 7, choices: [5, 6, 7] }],
  ['ten-frame-add', add(6, 7)],
  ['cross-ten', add(18, 5)],
  ['combine', add(12, 3)],
];
const get = (t: ActivityType) => {
  const d = activities[t];
  if (d === undefined) throw new Error(t + ' 없음');
  return d;
};
const init = (t: ActivityType, p: Problem) => get(t).init(p, { interaction: 'drag' });
const centerOf = (t: ActivityType, id: string): Vec2 => get(t).slots(init(t, cases.find((c) => c[0] === t)![1])).find((s) => s.id === id)!.center;

describe.each(cases)('%s: init', (type, problem) => {
  const ps = get(type).pieces(init(type, problem));
  test('움직일 낱개는 전부 added: true', () => {
    const loose = ps.filter((p) => !p.fixed && p.kind === 'unit');
    expect(loose.length).toBeGreaterThan(0);
    expect(loose.every((p) => p.added === true)).toBe(true);
  });
  test('처음부터 놓인 낱개(fixed)와 막대에는 added가 없다', () => {
    const rest = ps.filter((p) => p.fixed || p.kind === 'rod');
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.every((p) => !('added' in p))).toBe(true);
  });
});

describe('칸에 놓은 뒤에도 유지', () => {
  test.each([
    ['ten-frame-fill' as const, 'f3'],
    ['ten-frame-add' as const, 'f6'],
    ['cross-ten' as const, 'f8'],
    ['combine' as const, 'o3'],
  ])('%s', (type, slot) => {
    const p = cases.find((c) => c[0] === type)![1];
    const d = get(type);
    const after = d.reduce(init(type, p), { t: 'drop', pieceId: 'l0', at: centerOf(type, slot) } satisfies Action);
    const l0 = d.pieces(after).find((x: PieceView) => x.id === 'l0');
    expect(l0?.slot).toBe(slot);
    expect(l0?.added).toBe(true);
  });

  test('cross-ten: 묶은 뒤 이어 놓은 낱개도 added, 새 막대는 아니다', () => {
    const d = get('cross-ten');
    let s: BaseState = init('cross-ten', add(18, 5)); // 8칸 + 2개로 가득 → 막대, 남은 3개
    for (const [id, slot] of [['l0', 'f8'], ['l1', 'f9'], ['l2', 'f0']] as const) s = d.reduce(s, { t: 'drop', pieceId: id, at: centerOf('cross-ten', slot) });
    const ps = d.pieces(s);
    expect(ps.filter((p) => p.kind === 'rod').every((p) => p.added === undefined)).toBe(true);
    expect(ps.find((p) => p.id === 'l2')?.added).toBe(true);
  });
});

describe('다른 활동은 added가 없다', () => {
  const others: Array<[ActivityType, Problem]> = [
    ['count-objects', { kind: 'count', n: 5, choices: [4, 5, 6] }],
    ['bundle-ten', { kind: 'bundle', n: 23, tens: 2, ones: 3, tensChoices: [1, 2, 3], onesChoices: [2, 3, 4] }],
    ['place-value-build', { kind: 'build', n: 23 }],
    ['to-equation', { kind: 'equation', a: 7, b: 8, sum: 15, eqChoices: [{ a: 7, b: 8 }, { a: 8, b: 8 }, { a: 7, b: 9 }], choices: [14, 15, 16] }],
  ];
  test.each(others)('%s', (type, problem) => {
    const ps = get(type).pieces(init(type, problem));
    expect(ps.length).toBeGreaterThan(0);
    expect(ps.some((p) => 'added' in p)).toBe(false);
  });
});
