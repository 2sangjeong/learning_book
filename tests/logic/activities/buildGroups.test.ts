import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action } from '../../../src/logic/activities/contract.js';
import type { BuildGroupsState } from '../../../src/logic/activities/buildGroups.js';
import type { Problem } from '../../../src/logic/problem.js';

const def = activities['build-groups'];
if (def === undefined) throw new Error('build-groups가 등록되지 않았다');
const p12: Problem = { kind: 'groups', k: 4, m: 3, n: 12, answer: 12, choices: [10, 12, 14] };
const vars = { n: 12, k: 4, m: 3, r3: 1, r4: 0, r5: 0 };
const init = (p: Problem = p12, explain = false) => def.init(p, { interaction: 'drag', explain }) as BuildGroupsState;
const run = (s: BuildGroupsState, ...as: Action[]) => as.reduce((st, a) => def.reduce(st, a) as BuildGroupsState, s);
const consumed = (s: BuildGroupsState) => run(s, { t: 'effectsConsumed' });
const fresh = (p: Problem = p12) => consumed(init(p));
const centerOf = (s: BuildGroupsState, slot: string) => {
  const c = def.slots(s).find((x) => x.id === slot)?.center;
  if (c === undefined) throw new Error('없는 칸: ' + slot);
  return c;
};
/** 더미의 다음 낱개를 접시 plate의 칸 cell에 놓는다. */
const put = (s: BuildGroupsState, plate: number, cell: number): BuildGroupsState => {
  const piece = def.pieces(s).find((p) => p.slot === null);
  if (piece === undefined) throw new Error('더미가 비었다');
  return run(s, { t: 'drop', pieceId: piece.id, at: centerOf(s, 'p' + plate + 's' + cell) });
};
/** counts[i]개를 접시 i에 놓는다(접시 번호 순, 더미 앞에서부터). */
const lay = (counts: number[], s: BuildGroupsState = fresh()): BuildGroupsState => {
  let st = s;
  counts.forEach((c, i) => {
    for (let j = 0; j < c; j++) st = put(st, i, def.pieces(st).filter((p) => p.slot?.startsWith('p' + i + 's')).length);
  });
  return st;
};
const slotOf = (s: BuildGroupsState, id: string) => def.pieces(s).find((p) => p.id === id)?.slot;

describe('init', () => {
  test('4씩 3묶음: 9칸 접시 5개(칸 표시 없음) + 더미 15(목표보다 3개 많다), intro vars', () => {
    const s = init();
    const ps = def.pieces(s);
    expect(ps).toHaveLength(15);
    expect(ps.every((p) => p.slot === null && !p.fixed && p.kind === 'unit')).toBe(true);
    expect(ps[0]?.home).toEqual({ x: 0, y: 4.2 });
    expect(ps[14]?.home).toEqual({ x: 0, y: 6.2 });
    expect(def.slots(s)).toHaveLength(45);
    expect(def.slots(s)[0]).toEqual({ id: 'p0s0', center: { x: -1, y: -1 }, zone: 'plate:0' });
    expect(def.plates?.(s)).toHaveLength(5);
    expect(def.plates?.(s)[4]).toEqual({ id: 'plate:4', center: { x: 18.4, y: 0 }, radius: 2.2, tone: 'open', showSlots: false });
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'intro', vars }]);
  });
  test('다 했어요 버튼이 있고, 탭은 쓰지 않는다', () => {
    expect(def.submits).toBe(true);
    expect(def.supportsTap).toBe(false);
    const s = fresh();
    expect(run(s, { t: 'tap', pieceId: 'u0' })).toBe(s);
    expect(run(s, { t: 'autoPlace' })).toBe(s);
  });
  test('groups가 아니거나 범위 밖(k·m·n 25 초과)이면 거부', () => {
    expect(() => def.init({ kind: 'build', n: 3 }, { interaction: 'drag' })).toThrow(/groups 문제/);
    expect(() => def.init({ kind: 'groups', k: 6, m: 2, n: 12, answer: 12, choices: [] }, { interaction: 'drag' })).toThrow(/범위/);
    expect(() => def.init({ kind: 'groups', k: 5, m: 5, n: 25, answer: 25, choices: [] }, { interaction: 'drag' })).not.toThrow();
    expect(() => def.init({ kind: 'groups', k: 5, m: 6, n: 30, answer: 30, choices: [] }, { interaction: 'drag' })).toThrow(/범위/);
  });
  test('m이 5면 r3·r4·r5가 모두 1, m이 2면 모두 0', () => {
    const five = init({ kind: 'groups', k: 5, m: 5, n: 25, answer: 25, choices: [] });
    expect(five.effects).toEqual([{ t: 'say', line: 'intro', vars: { n: 25, k: 5, m: 5, r3: 1, r4: 1, r5: 1 } }]);
    expect(five.pieces).toHaveLength(28);
    const two = init({ kind: 'groups', k: 2, m: 2, n: 4, answer: 4, choices: [] });
    expect(two.effects).toEqual([{ t: 'say', line: 'intro', vars: { n: 4, k: 2, m: 2, r3: 0, r4: 0, r5: 0 } }]);
  });
});

describe('놓기', () => {
  test('빈 칸 가까이 놓으면 붙고(snap), 칸 밖이면 더미 제자리로(return)', () => {
    const s = put(fresh(), 0, 0);
    expect(s.effects).toEqual([{ t: 'snap', pieceId: 'u0', slot: 'p0s0' }]);
    const away = run(consumed(s), { t: 'drop', pieceId: 'u1', at: { x: 40, y: 40 } });
    expect(away.effects).toEqual([{ t: 'return', pieceId: 'u1' }]);
    expect(slotOf(away, 'u1')).toBeNull();
  });
  test('블록은 접시 사이·더미로 옮길 수 있다(모두 고정되지 않는다)', () => {
    const s = lay([4, 4]);
    const moved = run(consumed(s), { t: 'drop', pieceId: 'u0', at: centerOf(s, 'p2s0') });
    expect(slotOf(moved, 'u0')).toBe('p2s0');
    const back = run(consumed(moved), { t: 'drop', pieceId: 'u0', at: { x: 40, y: 40 } });
    expect(slotOf(back, 'u0')).toBeNull();
    expect(def.pieces(back).every((p) => !p.fixed)).toBe(true);
  });
  test('한 접시에는 최대 9개: 열 번째는 칸이 없어 더미로 돌아간다', () => {
    const s = lay([9]);
    expect(def.pieces(s).filter((p) => p.slot?.startsWith('p0s'))).toHaveLength(9);
    const tenth = run(consumed(s), { t: 'drop', pieceId: 'u9', at: centerOf(s, 'p0s4') });
    expect(tenth.effects).toEqual([{ t: 'return', pieceId: 'u9' }]);
    expect(slotOf(tenth, 'u9')).toBeNull();
  });
  test('없는 조각, 조작 중이 아닐 때의 drop은 같은 state', () => {
    const s = fresh();
    expect(def.reduce(s, { t: 'drop', pieceId: 'nope', at: { x: 0, y: 0 } })).toBe(s);
    const ask = run(lay([4, 4, 4]), { t: 'submit' });
    expect(ask.phase).toBe('ask');
    expect(def.reduce(ask, { t: 'drop', pieceId: 'u0', at: { x: 40, y: 40 } })).toBe(ask);
  });
});

describe('다 했어요(submit)', () => {
  test('접시 0·1·2에 4개씩 → ask, 정답 12 → 식 보여 주기(4 + 4 + 4), clean', () => {
    const s = run(consumed(lay([4, 4, 4])), { t: 'submit' });
    expect(s.phase).toBe('ask');
    expect(s.helpUsed).toBe(false);
    expect(s.effects).toEqual([{ t: 'say', line: 'ask', vars }]);
    const done = run(consumed(s), { t: 'answer', value: 12 });
    expect(done.phase).toBe('feedback');
    expect(done.result).toEqual({ correct: true, clean: true });
    expect(done.effects).toEqual([{ t: 'showEquation', line: 'equation', vars }]);
  });
  test('접시 번호는 건너뛰어도 된다(0·2·4번 접시에 4개씩)', () => {
    const s = run(lay([4, 0, 4, 0, 4]), { t: 'submit' });
    expect(s.phase).toBe('ask');
  });
  test('더미에 블록이 남아도 접시 조건이 맞으면 ask(일부러 3개 더 준다)', () => {
    const s = lay([4, 4, 4]);
    expect(def.pieces(s).filter((p) => p.slot === null)).toHaveLength(3);
    expect(run(s, { t: 'submit' }).phase).toBe('ask');
  });
  test('접시 4개에 3·3·3·3(Review Focus 1) → help + 접시마다 하나부터 + 한 묶음…네 묶음, 도움 뒤 만들기로 돌아가 intro, 블록 그대로', () => {
    const wrong = run(consumed(lay([3, 3, 3, 3])), { t: 'submit' });
    expect(wrong.phase).toBe('helping');
    expect(wrong.helpUsed).toBe(true);
    const ids = (from: number) => [0, 1, 2].map((j) => 'u' + String(from + j));
    expect(wrong.effects).toEqual([
      { t: 'say', line: 'help', vars },
      {
        t: 'countTogether',
        spoken: ['하나', '둘', '셋', '하나', '둘', '셋', '하나', '둘', '셋', '하나', '둘', '셋'],
        highlight: [...ids(0), ...ids(3), ...ids(6), ...ids(9)],
        groupStarts: [3, 6, 9],
      },
      { t: 'countTogether', spoken: ['한 묶음', '두 묶음', '세 묶음', '네 묶음'], highlight: ['plate:0', 'plate:1', 'plate:2', 'plate:3'], groupStarts: [1, 2, 3] },
    ]);
    const before = def.pieces(wrong);
    const back = run(consumed(wrong), { t: 'helpDone' });
    expect(back.phase).toBe('manipulate');
    expect(back.effects).toEqual([{ t: 'say', line: 'intro', vars }]);
    expect(def.pieces(back)).toEqual(before);
  });
  test('블록이 든 접시만 센다: 0번과 3번 접시에만 있으면 한 묶음·두 묶음, 접시 안은 칸 순서', () => {
    const wrong = run(consumed(lay([2, 0, 0, 5])), { t: 'submit' });
    expect(wrong.effects).toEqual([
      { t: 'say', line: 'help', vars },
      {
        t: 'countTogether',
        spoken: ['하나', '둘', '하나', '둘', '셋', '넷', '다섯'],
        highlight: ['u0', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6'],
        groupStarts: [2],
      },
      { t: 'countTogether', spoken: ['한 묶음', '두 묶음'], highlight: ['plate:0', 'plate:3'], groupStarts: [1] },
    ]);
  });
  test('k와 m을 바꿔 만든 경우(3개씩 4접시)도 틀린 submit이다', () => {
    expect(run(lay([3, 3, 3, 3]), { t: 'submit' }).phase).toBe('helping');
    expect(run(lay([4, 4, 4, 3]), { t: 'submit' }).phase).toBe('helping');
    expect(run(lay([4, 4]), { t: 'submit' }).phase).toBe('helping');
    expect(run(lay([4, 4, 5]), { t: 'submit' }).phase).toBe('helping');
    expect(run(lay([4, 4, 3, 1]), { t: 'submit' }).phase).toBe('helping');
  });
  test('블록이 하나도 없으면 아무 일도 없다(같은 state)', () => {
    const s = fresh();
    expect(run(s, { t: 'submit' })).toBe(s);
  });
  test('틀린 submit 뒤 고쳐서 맞혀도 clean:false', () => {
    const wrong = run(consumed(lay([4, 4, 3])), { t: 'submit' });
    const fixed = run(consumed(run(consumed(wrong), { t: 'helpDone' })), { t: 'drop', pieceId: 'u11', at: centerOf(wrong, 'p2s3') });
    const ask = run(consumed(fixed), { t: 'submit' });
    expect(ask.phase).toBe('ask');
    const done = run(consumed(ask), { t: 'answer', value: 12 });
    expect(done.result).toEqual({ correct: true, clean: false });
  });
  test('조작 중이 아닐 때의 submit은 같은 state', () => {
    const ask = run(lay([4, 4, 4]), { t: 'submit' });
    expect(def.reduce(ask, { t: 'submit' })).toBe(ask);
  });
  test('submittedAnswer = {plates: 블록이 든 접시의 블록 수(접시 번호 순)}', () => {
    expect(def.submittedAnswer?.(lay([0, 3, 0, 2]))).toEqual({ plates: [3, 2] });
    expect(def.submittedAnswer?.(fresh())).toEqual({ plates: [] });
  });
});

describe('합 카드(ask)', () => {
  const ask = () => run(consumed(lay([4, 4, 4])), { t: 'submit' });
  test('오답 → help + 접시마다 낱개를 누적으로(열둘까지, 접시 사이 쉼), 도움 뒤 ask로 돌아간다', () => {
    const s = run(consumed(ask()), { t: 'answer', value: 14 });
    expect(s.phase).toBe('helping');
    expect(s.effects).toEqual([
      { t: 'say', line: 'help', vars },
      {
        t: 'countTogether',
        spoken: ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열하나', '열둘'],
        highlight: ['u0', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9', 'u10', 'u11'],
        groupStarts: [4, 8],
      },
    ]);
    const back = run(consumed(s), { t: 'helpDone' });
    expect(back.phase).toBe('ask');
    expect(back.effects).toEqual([{ t: 'say', line: 'ask', vars }]);
    expect(run(consumed(back), { t: 'answer', value: 12 }).result).toEqual({ correct: true, clean: false });
  });
  test('조작 중의 answer·helpDone은 같은 state', () => {
    const s = fresh();
    expect(def.reduce(s, { t: 'answer', value: 12 })).toBe(s);
    expect(def.reduce(s, { t: 'helpDone' })).toBe(s);
  });
  test('effectsConsumed: feedback → done', () => {
    expect(run(run(consumed(ask()), { t: 'answer', value: 12 }), { t: 'effectsConsumed' }).phase).toBe('done');
  });
});

describe('explain', () => {
  test('시작 문장은 explain 하나이고, 놓기는 같으며, 다 했어요는 판정하지 않는다', () => {
    const s = init(p12, true);
    expect(s.effects).toEqual([{ t: 'say', line: 'explain', vars }]);
    const laid = lay([4, 4, 4], consumed(s));
    expect(def.pieces(laid).filter((p) => p.slot !== null)).toHaveLength(12);
    expect(run(laid, { t: 'submit' })).toBe(laid);
  });
});

describe('lineVars', () => {
  test('intro·ask·equation·help(vars에 r3·r4·r5가 있다)', () => {
    expect(def.lineVars(p12, { explain: false })).toEqual(['intro', 'ask', 'equation', 'help'].map((line) => ({ line, vars })));
  });
  test('explain이면 explain 한 줄', () => {
    expect(def.lineVars(p12, { explain: true })).toEqual([{ line: 'explain', vars }]);
  });
  test('groups가 아니면 던진다', () => {
    expect(() => def.lineVars({ kind: 'build', n: 3 }, { explain: false })).toThrow(/groups 문제/);
  });
});
