// K21: 강 활동(take-away·ten-frame-take)의 무작위 놓기 속성. 강의 조각 수 ≤ b, 칸 겹침 0, 낱개 slot null 0, 실패한 놓기는 slot을 그대로 둔다.
import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { Action, ActivityDef, BaseState } from '../../../src/logic/activities/contract.js';
import { inRiver } from '../../../src/logic/activities/riverCore.js';
import { createGenerator } from '../../../src/logic/generators/index.js';
import type { SubProblem } from '../../../src/logic/problem.js';
import { createRng, type Rng } from '../../../src/logic/rng.js';
import { b3Inline } from '../../fixtures/steps.js';

const SEEDS = 20;
const DROPS = 2000;

function randomDrop(def: ActivityDef, state: BaseState, rng: Rng): Action {
  const pieces = def.pieces(state);
  const slots = def.slots(state);
  const movable = pieces.filter((p) => !p.fixed);
  const piece = rng.pick(movable.length > 0 && rng.next() < 0.9 ? movable : pieces);
  if (rng.next() < 0.7) {
    const slot = rng.pick(slots); // 칸 근처(빈 칸이든 찬 칸이든)
    return { t: 'drop', pieceId: piece.id, at: { x: slot.center.x + (rng.next() - 0.5) * 0.6, y: slot.center.y + (rng.next() - 0.5) * 0.6 } };
  }
  return { t: 'drop', pieceId: piece.id, at: { x: rng.int(-20, 40), y: rng.int(-20, 40) } }; // 먼 곳
}

// 부하가 큰 병렬 실행(전체 verify)에서도 5초 기본 제한에 걸리지 않게 한다. 시드·반복 수는 그대로다.
const TIMEOUT_MS = 30_000;

describe.each([
  ['take-away', b3Inline.s1],
  ['ten-frame-take', b3Inline.s2],
] as const)('K21 %s: 무작위 놓기', (type, step) => {
  test(`시드 ${SEEDS}개 × ${DROPS}번 놓아도 불변식이 지켜진다`, () => {
    const def = activities[type] as ActivityDef;
    let failedDrops = 0;
    let riverFull = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = createRng(seed * 7919);
      const gen = createGenerator(step, rng);
      let problem = gen.next() as SubProblem;
      let state = def.init(problem, { interaction: 'drag' });
      for (let i = 0; i < DROPS; i++) {
        if (state.phase !== 'manipulate') {
          // 묻는 단계에서는 소리·답을 흘려보내 새 문제로 넘어간다(놓기만 검사한다)
          problem = gen.next() as SubProblem;
          state = def.init(problem, { interaction: 'drag' });
        }
        const before = def.pieces(state);
        const action = randomDrop(def, state, rng);
        state = def.reduce(state, action);
        const after = def.pieces(state);
        if (action.t === 'drop' && state.effects.at(-1)?.t === 'return') {
          failedDrops++;
          const was = before.find((p) => p.id === action.pieceId);
          expect(after.find((p) => p.id === action.pieceId)?.slot, '실패한 놓기 뒤 slot').toBe(was?.slot);
        }
        const slotIds = after.flatMap((p) => (p.slot === null ? [] : [p.slot]));
        expect(new Set(slotIds).size, '칸 id 중복').toBe(slotIds.length);
        expect(after.filter(inRiver).length, '강의 조각 수').toBeLessThanOrEqual(problem.b);
        expect(after.filter((p) => p.kind === 'unit' && p.slot === null), '낱개 slot null').toEqual([]);
        if (after.filter(inRiver).length === problem.b) riverFull++;
        if (state.effects.length > 30) state = def.reduce(state, { t: 'effectsConsumed' });
      }
    }
    expect(failedDrops).toBeGreaterThan(0); // 정책이 실패한 놓기에도 닿는다
    expect(riverFull).toBeGreaterThan(0); // 강이 가득 차는 경우에도 닿는다
  }, TIMEOUT_MS);
});
