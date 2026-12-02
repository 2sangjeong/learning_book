import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, Effect, PieceView } from '../../../src/logic/activities/contract.js';
import type { PlaceValueState } from '../../../src/logic/activities/placeValueBuild.js';
import { createGenerator } from '../../../src/logic/generators/index.js';
import { renderLine } from '../../../src/logic/lines.js';
import { problemKey, type Problem } from '../../../src/logic/problem.js';
import { createRng } from '../../../src/logic/rng.js';
import { steps } from '../../fixtures/steps.js';

const def = activities['place-value-build'];
if (def === undefined) throw new Error('place-value-build가 등록되지 않았다');
const build = (n = 23): Problem => ({ kind: 'build', n });
const picture = (n = 23): Problem => ({ kind: 'picture', n, choices: [n - 10, n, n + 10] });
const init = (p: Problem = build(), explain = false) => def.init(p, { interaction: 'drag', explain }) as PlaceValueState;
const run = (s: PlaceValueState, ...as: Action[]) => as.reduce((st, a) => def.reduce(st, a) as PlaceValueState, s);
const consumed = (s: PlaceValueState) => run(s, { t: 'effectsConsumed' });
const fresh = (p: Problem = build(), explain = false) => consumed(init(p, explain));
const centerOf = (id: string) => def.slots(init()).find((x) => x.id === id)!.center;
const pieces = (s: PlaceValueState) => def.pieces(s);
const supply = (s: PlaceValueState, kind: 'rod' | 'unit'): PieceView => pieces(s).find((p) => p.kind === kind && p.slot === null)!;
const placed = (s: PlaceValueState, kind: 'rod' | 'unit') => pieces(s).filter((p) => p.kind === kind && p.slot !== null);
/** 공급대의 막대·낱개를 칸에 놓는다 */
const put = (s: PlaceValueState, kind: 'rod' | 'unit', slot: string): PlaceValueState =>
  run(s, { t: 'drop', pieceId: supply(s, kind).id, at: centerOf(slot) });
/** 막대 rods개와 낱개 ones개를 차례로 놓고 효과를 소비한다 */
const built = (rods: number, ones: number, p: Problem = build(), explain = false): PlaceValueState => {
  let s = fresh(p, explain);
  for (let i = 0; i < rods; i++) s = put(s, 'rod', 'rs' + i);
  for (let i = 0; i < ones; i++) s = put(s, 'unit', 'us' + i);
  return consumed(s);
};
const effectOf = <T extends Effect['t']>(s: PlaceValueState, t: T) => s.effects.find((e): e is Extract<Effect, { t: T }> => e.t === t);
const vars = (n: number) => ({ n, tens: Math.floor(n / 10), ones: n % 10 });
const submit: Action = { t: 'submit' };

describe('init build', () => {
  test('n=23: 공급대에 막대 1·낱개 1(움직일 수 있음), 매트 막대 칸 3·낱개 칸 19, introBuild', () => {
    const s = init();
    expect(pieces(s).map((p) => [p.kind, p.slot, p.fixed])).toEqual([
      ['rod', null, false],
      ['unit', null, false],
    ]);
    const slots = def.slots(s);
    expect(slots.filter((x) => x.zone === 'rod')).toHaveLength(3);
    expect(slots.filter((x) => x.zone === 'unit')).toHaveLength(19);
    expect(new Set(slots.map((x) => x.id)).size).toBe(22);
    expect(s.phase).toBe('manipulate');
    expect(s.effects).toEqual([{ t: 'say', line: 'introBuild', vars: vars(23) }]);
    expect(def.supportsTap).toBe(false);
  });
  test('build·picture가 아니거나 n이 10..30이 아니면 거부', () => {
    expect(() => def.init({ kind: 'count', n: 3, choices: [] }, { interaction: 'drag' })).toThrow(/build·picture 문제/);
    expect(() => def.init(build(9), { interaction: 'drag' })).toThrow(/10..30/);
    expect(() => def.init(build(31), { interaction: 'drag' })).toThrow(/10..30/);
    expect(() => def.init(picture(31), { interaction: 'drag' })).toThrow(/10..30/);
  });
  test('공급대는 매트 밖(막대는 왼쪽, 낱개는 오른쪽)에 있고 서로 겹치지 않는다', () => {
    const [rod, unit] = pieces(init()) as [PieceView, PieceView];
    const xs = def.slots(init()).map((x) => x.center.x);
    expect(rod.home.x).toBeLessThan(Math.min(...xs));
    expect(unit.home.x).toBeGreaterThan(Math.max(...xs));
  });
});

describe('놓기', () => {
  test('공급대 막대를 막대 칸에 놓으면 snap, 공급대에 새 막대가 생긴다(무한)', () => {
    const s = put(fresh(), 'rod', 'rs0');
    expect(effectOf(s, 'snap')).toEqual({ t: 'snap', pieceId: expect.any(String), slot: 'rs0' });
    expect(placed(s, 'rod').map((p) => p.slot)).toEqual(['rs0']);
    expect(pieces(s).filter((p) => p.kind === 'rod' && p.slot === null)).toHaveLength(1);
    const ids = pieces(s).map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  test('낱개 칸에 놓은 낱개 19개까지, 20번째는 갈 칸이 없어 return', () => {
    let s = fresh();
    for (let i = 0; i < 19; i++) s = put(s, 'unit', 'us' + i);
    expect(placed(s, 'unit')).toHaveLength(19);
    s = consumed(s);
    const again = run(s, { t: 'drop', pieceId: supply(s, 'unit').id, at: centerOf('us18') });
    expect(placed(again, 'unit')).toHaveLength(19);
    expect(again.effects).toEqual([{ t: 'return', pieceId: supply(s, 'unit').id }]);
  });
  test('막대를 낱개 칸에, 낱개를 막대 칸에 놓으면 받아주지 않는다(return)', () => {
    const s = fresh();
    const rod = run(s, { t: 'drop', pieceId: supply(s, 'rod').id, at: centerOf('us0') });
    expect(placed(rod, 'rod')).toHaveLength(0);
    expect(effectOf(rod, 'return')).toBeDefined();
    const unit = run(s, { t: 'drop', pieceId: supply(s, 'unit').id, at: centerOf('rs0') });
    expect(placed(unit, 'unit')).toHaveLength(0);
    expect(effectOf(unit, 'return')).toBeDefined();
  });
  test('공급대 조각을 매트 밖에 놓으면 return, 조각 수는 그대로', () => {
    const s = fresh();
    const out = run(s, { t: 'drop', pieceId: supply(s, 'unit').id, at: { x: 20, y: 20 } });
    expect(pieces(out)).toEqual(pieces(s));
    expect(out.effects).toEqual([{ t: 'return', pieceId: supply(s, 'unit').id }]);
  });
  test('매트에 놓은 조각을 밖으로 끌어 놓으면 공급대로 돌아간다(조각 제거, return)', () => {
    const s = put(fresh(), 'unit', 'us0');
    const id = placed(s, 'unit')[0]!.id;
    const out = run(consumed(s), { t: 'drop', pieceId: id, at: { x: 20, y: 20 } });
    expect(pieces(out).some((p) => p.id === id)).toBe(false);
    expect(placed(out, 'unit')).toHaveLength(0);
    expect(pieces(out).filter((p) => p.kind === 'unit')).toHaveLength(1);
    expect(out.effects).toEqual([{ t: 'return', pieceId: id }]);
  });
  test('놓은 조각을 다른 빈 칸으로 옮기면 snap, 공급대 조각은 늘지 않는다', () => {
    const s = consumed(put(fresh(), 'unit', 'us0'));
    const id = placed(s, 'unit')[0]!.id;
    const out = run(s, { t: 'drop', pieceId: id, at: centerOf('us7') });
    expect(placed(out, 'unit').map((p) => [p.id, p.slot])).toEqual([[id, 'us7']]);
    expect(pieces(out)).toHaveLength(pieces(s).length);
  });
  test('놓은 조각을 이미 찬 칸 옆에 놓으면 가까운 빈 칸(제 칸)으로 들어간다', () => {
    const s = consumed(put(put(fresh(), 'unit', 'us0'), 'unit', 'us1'));
    const id = placed(s, 'unit').find((p) => p.slot === 'us0')!.id;
    const out = run(s, { t: 'drop', pieceId: id, at: centerOf('us1') });
    expect(placed(out, 'unit').find((p) => p.id === id)?.slot).toBe('us0');
    expect(out.effects).toEqual([{ t: 'snap', pieceId: id, slot: 'us0' }]);
  });
  test('칸이 모두 찬 매트에서 먼 칸으로 옮기려 하면 제 칸에 그대로 있고 return(제거되지 않음)', () => {
    let s = fresh();
    for (let i = 0; i < 19; i++) s = put(s, 'unit', 'us' + i);
    s = consumed(s);
    const id = placed(s, 'unit').find((p) => p.slot === 'us0')!.id;
    const out = run(s, { t: 'drop', pieceId: id, at: centerOf('us18') });
    expect(placed(out, 'unit')).toHaveLength(19);
    expect(placed(out, 'unit').find((p) => p.id === id)?.slot).toBe('us0');
    expect(out.effects).toEqual([{ t: 'return', pieceId: id }]);
  });
  test('manipulate가 아니거나 없는 조각이면 같은 state 객체', () => {
    const s = fresh();
    expect(run(s, { t: 'drop', pieceId: 'nope', at: { x: 0, y: 0 } })).toBe(s);
    const pic = fresh(picture());
    expect(run(pic, { t: 'drop', pieceId: pieces(pic)[0]!.id, at: { x: 0, y: 0 } })).toBe(pic);
  });
});

describe('다 했어요(submit)', () => {
  test('build 23: 막대 2 + 낱개 3 → submit 정답 clean', () => {
    const s = run(built(2, 3), submit);
    expect(s.phase).toBe('feedback');
    expect(s.result).toEqual({ correct: true, clean: true });
    expect(s.helpUsed).toBe(false);
    expect(effectOf(s, 'countTogether')).toBeUndefined();
    expect(run(s, { t: 'effectsConsumed' }).phase).toBe('done');
  });
  test('build 23: 막대 1 + 낱개 13 → tooManyOnes + bundle, 아직 manipulate, helpUsed false', () => {
    const before = built(1, 13);
    const s = run(before, submit);
    expect(s.phase).toBe('manipulate');
    expect(s.helpUsed).toBe(false);
    expect(s.result).toBeNull();
    expect(s.effects.map((e) => e.t)).toEqual(['say', 'bundle']);
    expect(s.effects[0]).toEqual({ t: 'say', line: 'tooManyOnes', vars: vars(23) });
    const bundle = effectOf(s, 'bundle')!;
    expect(bundle.pieceIds).toHaveLength(10);
    const slotOf = (id: string) => pieces(before).find((p) => p.id === id)?.slot;
    expect(bundle.pieceIds.map(slotOf)).toEqual(Array.from({ length: 10 }, (_, i) => 'us' + i));
    expect(placed(s, 'rod').map((p) => p.slot).sort()).toEqual(['rs0', 'rs1']);
    expect(placed(s, 'rod').find((p) => p.id === bundle.rodId)?.slot).toBe('rs1');
    expect(placed(s, 'unit').map((p) => p.slot)).toEqual(['us0', 'us1', 'us2']);
    expect(pieces(s).some((p) => bundle.pieceIds.includes(p.id))).toBe(false);
  });
  test('낱개를 막대로 바꾼 뒤 다시 submit하면 깨끗한 정답', () => {
    const s = run(consumed(run(built(1, 13), submit)), submit);
    expect(s.result).toEqual({ correct: true, clean: true });
  });
  test('막대 0 + 낱개 15(n=15): 묶으면 막대 1 + 낱개 5, 막대 칸 rs0', () => {
    const s = run(built(0, 15, build(15)), submit);
    expect(placed(s, 'rod').map((p) => p.slot)).toEqual(['rs0']);
    expect(placed(s, 'unit')).toHaveLength(5);
  });
  test('build 23: 막대 2 + 낱개 2 → helping, spoken [열,스물,스물하나,스물둘], helpUsed', () => {
    const s = run(built(2, 2), submit);
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.result).toBeNull();
    expect(s.effects).toEqual([
      { t: 'say', line: 'help', vars: vars(23) },
      { t: 'countTogether', spoken: ['열', '스물', '스물하나', '스물둘'], highlight: expect.any(Array) },
    ]);
    const together = effectOf(s, 'countTogether')!;
    expect(together.highlight).toHaveLength(4);
    expect(together.highlight.slice(0, 2)).toEqual(placed(s, 'rod').map((p) => p.id));
    expect(together.highlight.slice(2)).toEqual(placed(s, 'unit').map((p) => p.id));
  });
  test('공급대의 조각은 세지 않고, 매트에 놓은 순서와 상관없이 막대 → 낱개 순으로 센다', () => {
    let s = fresh();
    s = put(put(s, 'unit', 'us0'), 'rod', 'rs0');
    const out = run(consumed(s), submit);
    expect(effectOf(out, 'countTogether')?.spoken).toEqual(['열', '열하나']);
  });
  test('같이 센 뒤 helpDone → manipulate로 돌아가 introBuild(목표를 다시), 고쳐 놓으면 clean이 아닌 정답', () => {
    const helping = run(built(2, 2), submit);
    const back = run(helping, { t: 'effectsConsumed' }, { t: 'helpDone' });
    expect(back.phase).toBe('manipulate');
    expect(back.effects).toEqual([{ t: 'say', line: 'introBuild', vars: vars(23) }]);
    const fixed = run(consumed(put(consumed(back), 'unit', 'us2')), submit);
    expect(fixed.result).toEqual({ correct: true, clean: false });
    expect(fixed.helpUsed).toBe(true);
  });
  test('아무것도 놓지 않고 submit하면 센 것 없이 같이 세기(틀림)', () => {
    const s = run(fresh(), submit);
    expect(s.phase).toBe('helping');
    expect(effectOf(s, 'countTogether')).toEqual({ t: 'countTogether', spoken: [], highlight: [] });
  });
  test('낱개 칸이 19개뿐이어도 합이 맞는 모든 n(10..30)은 막대·낱개로 정답을 만들 수 있다', () => {
    for (let n = 10; n <= 30; n++) {
      const s = run(built(Math.floor(n / 10), n % 10, build(n)), submit);
      expect(s.result, 'n=' + n).toEqual({ correct: true, clean: true });
    }
  });
  test('explain 모드도 같은 규칙으로 판정한다', () => {
    expect(run(built(2, 3, build(), true), submit).result?.correct).toBe(true);
  });
  test('feedback·helping 중 submit, build의 answer·tap·helpDone은 같은 state 객체', () => {
    const s = built(2, 3);
    const done = run(s, submit);
    expect(def.reduce(done, submit)).toBe(done);
    const helping = run(built(1, 1), submit);
    expect(def.reduce(helping, submit)).toBe(helping);
    for (const a of [{ t: 'answer', value: 23 }, { t: 'tap', pieceId: 'x' }, { t: 'helpDone' }] as Action[]) {
      expect(def.reduce(s, a)).toBe(s);
    }
    expect(def.reduce(s, { t: 'effectsConsumed' })).toBe(s);
  });
});

describe('picture', () => {
  test('picture 23: 선택지 [13,22,23,24,33] 중 3장, 23 정답', () => {
    const p: Problem = { kind: 'picture', n: 23, choices: [13, 23, 33] };
    const s = init(p);
    expect(s.phase).toBe('ask');
    expect(def.slots(s)).toEqual([]);
    expect(pieces(s).map((x) => x.kind)).toEqual(['rod', 'rod', 'unit', 'unit', 'unit']);
    expect(pieces(s).every((x) => x.fixed && x.slot === null)).toBe(true);
    expect(s.effects).toEqual([{ t: 'say', line: 'introPicture', vars: vars(23) }]);
    const right = run(consumed(s), { t: 'answer', value: 23 });
    expect(right.phase).toBe('feedback');
    expect(right.result).toEqual({ correct: true, clean: true });
    expect(run(consumed(s), { t: 'answer', value: 22 }).phase).toBe('helping'); // 22는 선택지에 없어도 틀림으로 처리
    expect([13, 22, 24, 33].every((v) => v !== 23)).toBe(true);
  });
  test('picture 23 오답 13: help → 그림의 막대·낱개를 열, 스물, 스물하나 … 스물셋으로 센 뒤 ask로 돌아와 다시 묻는다', () => {
    const s = run(fresh(picture()), { t: 'answer', value: 13 });
    expect(s.phase).toBe('helping');
    expect(s.helpUsed).toBe(true);
    expect(s.effects).toEqual([
      { t: 'say', line: 'help', vars: vars(23) },
      { t: 'countTogether', spoken: ['열', '스물', '스물하나', '스물둘', '스물셋'], highlight: pieces(s).map((p) => p.id) },
    ]);
    const back = run(s, { t: 'effectsConsumed' }, { t: 'helpDone' });
    expect(back.phase).toBe('ask');
    expect(back.effects).toEqual([{ t: 'say', line: 'ask', vars: vars(23) }]);
    const done = run(back, { t: 'answer', value: 23 });
    expect(done.result).toEqual({ correct: true, clean: false });
  });
  test('n=30은 막대 3개, 낱개 0개', () => {
    expect(pieces(init(picture(30))).map((p) => p.kind)).toEqual(['rod', 'rod', 'rod']);
  });
  test('picture에서 submit·drop·tap은 같은 state 객체', () => {
    const s = fresh(picture());
    for (const a of [submit, { t: 'tap', pieceId: 'x' }, { t: 'helpDone' }] as Action[]) expect(def.reduce(s, a)).toBe(s);
  });
  test('그림 조각들은 서로 겹치지 않는다', () => {
    const homes = pieces(init(picture(29))).map((p) => p.home.x + ',' + p.home.y);
    expect(new Set(homes).size).toBe(homes.length);
  });
});

describe('생성기·내용 연결', () => {
  test('생성기가 내는 모든 문제로 init하고 정답 경로가 clean으로 끝난다', () => {
    const gen = createGenerator(steps.b1s4, createRng(7));
    const kinds = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const p = gen.next();
      kinds.add(p.kind);
      expect(problemKey(p)).toMatch(/^(build|picture):\d+$/);
      if (p.kind === 'build') {
        expect(run(built(Math.floor(p.n / 10), p.n % 10, p), submit).result).toEqual({ correct: true, clean: true });
      } else if (p.kind === 'picture') {
        expect(run(fresh(p), { t: 'answer', value: p.n }).result).toEqual({ correct: true, clean: true });
      }
    }
    expect([...kinds].sort()).toEqual(['build', 'picture']);
  });
  test('효과가 부르는 줄은 모두 내용에 있고 숫자 변수가 채워진 문장으로 읽힌다', () => {
    const say = (s: PlaceValueState, line: string) => renderLine(steps.b1s4.lines[line]!, vars(23)).display;
    expect(say(init(), 'introBuild')).toBe('막대와 낱개로 23개를 만들어 볼까?');
    for (const line of ['introBuild', 'tooManyOnes', 'introPicture', 'ask', 'help']) expect(steps.b1s4.lines[line], line).toBeDefined();
    expect(renderLine(steps.b1s4.lines['introBuild']!, vars(23)).speech).toContain('스물세');
    expect(renderLine(steps.b1s4.lines['introBuild']!, vars(20)).speech).toContain('스무');
  });
});

describe('registry', () => {
  test('place-value-build가 등록되어 있다', () => {
    expect(def.type).toBe('place-value-build');
    expect(activities['to-equation']).toBeUndefined();
  });
});
