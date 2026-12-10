// K22: break-ten의 무작위 놓기·막대 누르기 속성. 막대×10 + 낱개 = a, 풀기는 §2.4 조건에서만 문제당 한 번, 강의 수 ≤ b, 칸 겹침 0.
import { describe, expect, test } from 'vitest';
import { breakTen, type BreakTenState } from '../../../src/logic/activities/breakTen.js';
import type { Action } from '../../../src/logic/activities/contract.js';
import { inRiver } from '../../../src/logic/activities/riverCore.js';
import { createGenerator } from '../../../src/logic/generators/index.js';
import type { SubProblem } from '../../../src/logic/problem.js';
import { createRng, type Rng } from '../../../src/logic/rng.js';
import { b3Inline } from '../../fixtures/steps.js';

const SEEDS = 20;
const ACTIONS = 2000;

/** 섞어서 낸다: 막대 누르기 25%, 강 밖 낱개를 빈 강 칸으로 40%, 나머지는 칸 근처·먼 곳 놓기(막대 놓기도 섞인다). */
function randomAction(state: BreakTenState, rng: Rng): Action {
  const { pieces } = state;
  const slots = breakTen.slots(state);
  const r = rng.next();
  if (r < 0.25) {
    const rods = pieces.filter((p) => p.kind === 'rod');
    return { t: 'tap', pieceId: (rods.length > 0 && rng.next() < 0.8 ? rng.pick(rods) : rng.pick(pieces)).id };
  }
  if (r < 0.65) {
    const outside = pieces.filter((p) => p.kind === 'unit' && !inRiver(p));
    const free = slots.filter((s) => s.zone === 'river' && !pieces.some((p) => p.slot === s.id));
    if (outside.length > 0 && free.length > 0) return { t: 'drop', pieceId: rng.pick(outside).id, at: { ...rng.pick(free).center } };
  }
  const piece = rng.pick(pieces.filter((p) => !p.fixed).length > 0 && rng.next() < 0.9 ? pieces.filter((p) => !p.fixed) : pieces);
  if (rng.next() < 0.7) {
    const slot = rng.pick(slots);
    return { t: 'drop', pieceId: piece.id, at: { x: slot.center.x + (rng.next() - 0.5) * 0.6, y: slot.center.y + (rng.next() - 0.5) * 0.6 } };
  }
  return { t: 'drop', pieceId: piece.id, at: { x: rng.int(-20, 40), y: rng.int(-20, 40) } };
}

const frameUnits = (s: BreakTenState): number => s.pieces.filter((p) => p.kind === 'unit' && !inRiver(p)).length;
const riverCount = (s: BreakTenState): number => s.pieces.filter(inRiver).length;

// 부하가 큰 병렬 실행(전체 verify)에서도 5초 기본 제한에 걸리지 않게 한다. 시드·반복 수는 그대로다.
const TIMEOUT_MS = 30_000;

describe('K22 break-ten: 무작위 놓기·막대 누르기', () => {
  test(`시드 ${SEEDS}개 × ${ACTIONS}번 해도 불변식이 지켜진다`, () => {
    let unbundles = 0;
    let riverFull = 0;
    let failedDrops = 0;
    let needSays = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = createRng(seed * 104729);
      const gen = createGenerator(b3Inline.s3, rng);
      let problem = gen.next() as SubProblem;
      let state = breakTen.init(problem, { interaction: 'drag', explain: rng.next() < 0.3 });
      let unbundlesHere = 0;
      const total = (s: BreakTenState): number => s.pieces.reduce((n, p) => n + (p.kind === 'rod' ? 10 : 1), 0);
      expect(total(state)).toBe(problem.a);
      for (let i = 0; i < ACTIONS; i++) {
        if (state.phase !== 'manipulate') {
          problem = gen.next() as SubProblem;
          state = breakTen.init(problem, { interaction: 'drag', explain: rng.next() < 0.3 });
          unbundlesHere = 0;
        }
        const before = eat0(state); // 앞 동작의 효과는 재생된 것으로 치고, 이번 동작이 낸 효과만 본다
        const action = randomAction(before, rng);
        state = breakTen.reduce(before, action);
        const fresh = state.effects;
        const unbundle = fresh.filter((e) => e.t === 'unbundle');
        if (unbundle.length > 0) {
          // 풀린 직전 state는 §2.4 조건을 만족했다
          expect(action.t).toBe('tap');
          expect(before.phase).toBe('manipulate');
          expect(before.unbundled).toBe(false);
          expect(problem.b - riverCount(before)).toBeGreaterThan(frameUnits(before));
          unbundlesHere += unbundle.length;
          unbundles++;
        }
        if (action.t === 'tap' && unbundle.length === 0) expect(state).toBe(before); // 풀리지 않은 누르기는 같은 state
        if (fresh.some((e) => e.t === 'return')) failedDrops++;
        needSays += fresh.filter((e) => e.t === 'say' && e.line === 'needUnbundle').length;
        expect(unbundlesHere, '풀기 횟수').toBeLessThanOrEqual(1);
        expect(total(state), '막대×10 + 낱개').toBe(problem.a);
        expect(riverCount(state), '강의 수').toBeLessThanOrEqual(problem.b);
        const slotIds = state.pieces.flatMap((p) => (p.slot === null ? [] : [p.slot]));
        expect(new Set(slotIds).size, '칸 id 중복').toBe(slotIds.length);
        expect(state.pieces.filter((p) => p.kind === 'unit' && p.slot === null), '낱개 slot null').toEqual([]);
        expect(new Set(state.pieces.map((p) => p.id)).size, '조각 id 중복').toBe(state.pieces.length);
        if (riverCount(state) === problem.b) riverFull++;
      }
    }
    expect(unbundles).toBeGreaterThan(0); // 정책이 막대 풀기에 닿는다
    expect(riverFull).toBeGreaterThan(0); // 강이 가득 차는 경우에도 닿는다
    expect(failedDrops).toBeGreaterThan(0);
    expect(needSays).toBeGreaterThan(0);
  }, TIMEOUT_MS);
});

/** 뷰가 효과를 재생한 것으로 치고 비운다(상태가 다 소비된 뒤 새 효과만 남도록). */
function eat0(s: BreakTenState): BreakTenState {
  return breakTen.reduce(s, { t: 'effectsConsumed' });
}
