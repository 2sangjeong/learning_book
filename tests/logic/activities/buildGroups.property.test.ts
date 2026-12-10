// K23: 몇씩 몇 묶음은 "블록이 든 접시가 정확히 m개이고 모두 k개일 때만" 다음(ask)으로 간다. 100%.
import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';
import type { ActivityDef } from '../../../src/logic/activities/contract.js';
import type { BuildGroupsState } from '../../../src/logic/activities/buildGroups.js';
import { createRng, type Rng } from '../../../src/logic/rng.js';
import type { Problem } from '../../../src/logic/problem.js';

const registered = activities['build-groups'];
if (registered === undefined) throw new Error('build-groups가 등록되지 않았다');
const def: ActivityDef = registered;
const SEEDS = 20;
const ROUNDS = 2000;

function slotOf(s: BuildGroupsState, plate: number, cell: number): { x: number; y: number } {
  const c = def.slots(s).find((x) => x.id === 'p' + String(plate) + 's' + String(cell))?.center;
  if (c === undefined) throw new Error('없는 칸');
  return { ...c };
}

/** 접시별 개수 계획대로 더미 낱개를 놓는다(앞 칸부터). */
function lay(s0: BuildGroupsState, counts: number[]): BuildGroupsState {
  let s = s0;
  counts.forEach((c, i) => {
    for (let j = 0; j < c; j++) {
      const piece = def.pieces(s).find((p) => p.slot === null);
      if (piece === undefined) return;
      s = def.reduce(s, { t: 'drop', pieceId: piece.id, at: slotOf(s, i, j) }) as BuildGroupsState;
    }
  });
  return s;
}

/** 시험이 직접 센 접시별 블록 수(블록이 든 접시만, 접시 번호순): 조각의 칸 id `p{i}s{j}`를 읽어 센다. 더미·기준 칸은 세지 않는다. 활동의 submittedAnswer와 독립이다. */
function countPlates(s: BuildGroupsState): number[] {
  const byPlate = new Map<number, number>();
  for (const p of def.pieces(s)) {
    const m = p.slot === null ? null : /^p(\d)s\d$/.exec(p.slot);
    if (m !== null) byPlate.set(Number(m[1]), (byPlate.get(Number(m[1])) ?? 0) + 1);
  }
  return [...byPlate.entries()].sort(([a], [b]) => a - b).map(([, c]) => c);
}

/** 무작위로 흩어 놓고 몇 개는 접시 사이로 옮기거나 더미로 돌린다. */
function scatter(s0: BuildGroupsState, rng: Rng): BuildGroupsState {
  let s = s0;
  for (let i = 0; i < rng.int(0, 40); i++) {
    const piece = rng.pick(def.pieces(s));
    const at = rng.next() < 0.15 ? { x: 99, y: 99 } : slotOf(s, rng.int(0, 4), rng.int(0, 8));
    s = def.reduce(s, { t: 'drop', pieceId: piece.id, at }) as BuildGroupsState;
  }
  return s;
}

describe('K23 몇씩 몇 묶음: ask ⇔ 블록이 든 접시가 m개이고 모두 k개', () => {
  test(`시드 ${SEEDS} × 놓기·submit ${ROUNDS}번`, () => {
    let asks = 0;
    let helps = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = createRng(seed);
      const k = rng.int(2, 5);
      const m = rng.int(2, 5);
      const problem: Problem = { kind: 'groups', k, m, n: k * m, answer: k * m, choices: [] };
      for (let round = 0; round < ROUNDS; round++) {
        const base = def.reduce(def.init(problem, { interaction: 'drag' }), { t: 'effectsConsumed' }) as BuildGroupsState;
        const r = rng.next();
        let s: BuildGroupsState;
        if (r < 0.4) {
          // 맞게(또는 한 접시만 어긋나게) 만든다: 접시 m개를 무작위 번호에 k개씩
          const plates = [0, 1, 2, 3, 4].sort(() => rng.next() - 0.5).slice(0, m);
          const counts = [0, 0, 0, 0, 0];
          for (const p of plates) counts[p] = k;
          const bump = (i: number, by: number): void => void (counts[i] = (counts[i] ?? 0) + by);
          if (rng.next() < 0.4) bump(rng.pick(plates), rng.pick([-1, 1]));
          if (rng.next() < 0.1) bump(rng.pick([0, 1, 2, 3, 4]), 1);
          s = lay(base, counts);
        } else if (r < 0.6) {
          s = lay(base, [0, 1, 2, 3, 4].map(() => rng.int(0, 9)));
        } else {
          s = scatter(base, rng);
        }
        const got = countPlates(s); // 기댓값은 시험이 조각 자리에서 직접 센다(활동의 plateCounts에 기대지 않는다)
        const expected = got.length === m && got.every((c) => c === k);
        const after = def.reduce(s, { t: 'submit' }) as BuildGroupsState;
        if (got.length === 0) {
          expect(after).toBe(s); // 놓은 것이 없으면 아무 일도 없다
          continue;
        }
        expect(after.phase === 'ask', `seed ${seed} round ${round} counts ${got.join(',')} k${k} m${m}`).toBe(expected);
        if (!expected) expect(after.phase).toBe('helping');
        // 맞게 만든 경우에만 정답(n) 카드로 풀이가 끝난다
        if (expected) {
          expect(after.result).toBeNull();
          expect((def.reduce(after, { t: 'answer', value: k * m }) as BuildGroupsState).result).toEqual({ correct: true, clean: true });
          asks++;
        } else helps++;
      }
    }
    expect(asks).toBeGreaterThan(1000); // 맞게 만든 경우가 충분히 나온다
    expect(helps).toBeGreaterThan(1000);
  }, 30_000);
});
