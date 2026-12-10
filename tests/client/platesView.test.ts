import { describe, expect, test } from 'vitest';
import { activities } from '../../src/logic/activities/index.js';
import type { Action } from '../../src/logic/activities/contract.js';
import { MAX_PLATES, PLATE_PITCH, REF_CENTER, type PlateState } from '../../src/logic/activities/plateCore.js';
import type { Problem } from '../../src/logic/problem.js';
import { boundsOf } from '../../src/client/view3d/views/plates.js';

const problems: Problem[] = [
  { kind: 'groups', k: 2, m: 2, n: 4, answer: 2, choices: [1, 2, 3] },
  { kind: 'groups', k: 5, m: 5, n: 25, answer: 5, choices: [4, 5, 6] },
  { kind: 'groups', k: 4, m: 3, n: 12, answer: 3, choices: [2, 3, 4] },
];
const inside = (b: ReturnType<typeof boundsOf>, x: number, y: number, r = 0): boolean => x - r >= b.minX && x + r <= b.maxX && y - r >= b.minY && y + r <= b.maxY;

describe('접시 뷰의 화면 범위(최대 배치)', () => {
  test('범위는 기준 접시 왼쪽 끝부터 접시 5개 오른쪽 끝, 더미 4줄 아래까지 덮는다', () => {
    const b = boundsOf();
    expect(b.minX).toBeLessThan(REF_CENTER.x);
    expect(b.maxX).toBeGreaterThan((MAX_PLATES - 1) * PLATE_PITCH);
    expect(b.minY).toBeLessThan(0);
    expect(b.maxY).toBeGreaterThan(6); // 더미 4줄의 마지막 줄(y 6)
  });
  test('몇의 몇 배: 문제가 달라도(k·m 최소·최대) 모든 칸·조각 자리·원판이 같은 범위 안에 들어온다', () => {
    const def = activities['times-of']!;
    const b = boundsOf();
    for (const p of problems) {
      const s = def.init(p, { interaction: 'drag' });
      for (const sl of def.slots(s)) expect(inside(b, sl.center.x, sl.center.y, 0.5), sl.id).toBe(true);
      for (const pc of def.pieces(s)) expect(inside(b, pc.home.x, pc.home.y, 0.5), pc.id).toBe(true);
      for (const pl of def.plates!(s)) expect(inside(b, pl.center.x, pl.center.y, pl.radius), pl.id).toBe(true);
    }
  });
  test('같은 수씩 묶기: m=5를 모두 채워 접시 5개가 보이는 상태에서도 접시·칸·조각이 범위 안에 들어온다', () => {
    const def = activities['make-groups']!;
    const b = boundsOf();
    let s = def.init(problems[1]!, { interaction: 'drag' }) as PlateState;
    for (let i = 0; i < 25; i++) {
      const piece = def.pieces(s).find((p) => p.slot === null && !p.fixed)!;
      const slot = def.slots(s).find((x) => !def.pieces(s).some((p) => p.slot === x.id))!;
      s = def.reduce(s, { t: 'drop', pieceId: piece.id, at: slot.center } as Action) as PlateState;
    }
    expect(def.plates!(s)).toHaveLength(5);
    expect(def.plates!(s).every((v) => v.tone === 'done')).toBe(true);
    for (const pl of def.plates!(s)) expect(inside(b, pl.center.x, pl.center.y, pl.radius), pl.id).toBe(true);
    for (const sl of def.slots(s)) expect(inside(b, sl.center.x, sl.center.y, 0.5), sl.id).toBe(true);
    for (const pc of def.pieces(s)) expect(inside(b, pc.home.x, pc.home.y, 0.5), pc.id).toBe(true);
  });
});
