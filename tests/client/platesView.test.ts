import { describe, expect, test } from 'vitest';
import { activities } from '../../src/logic/activities/index.js';
import { MAX_PLATES, PLATE_PITCH, REF_CENTER } from '../../src/logic/activities/plateCore.js';
import type { Problem } from '../../src/logic/problem.js';
import { boundsOf } from '../../src/client/view3d/views/plates.js';

const problems: Problem[] = [
  { kind: 'groups', k: 2, m: 2, n: 4, answer: 2, choices: [1, 2, 3] },
  { kind: 'groups', k: 5, m: 5, n: 25, answer: 5, choices: [4, 5, 6] },
  { kind: 'groups', k: 4, m: 3, n: 12, answer: 3, choices: [2, 3, 4] },
];

describe('접시 뷰의 화면 범위(최대 배치)', () => {
  test('문제와 활동이 달라도 같은 범위다(카메라가 문제마다 움직이지 않는다)', () => {
    const b = boundsOf();
    expect(b.minX).toBeLessThan(REF_CENTER.x);
    expect(b.maxX).toBeGreaterThan((MAX_PLATES - 1) * PLATE_PITCH);
    expect(b.minY).toBeLessThan(0);
    expect(b.maxY).toBeGreaterThan(6); // 더미 4줄의 마지막 줄(y 6)
  });
  test('몇의 몇 배의 모든 칸·조각 자리·원판이 범위 안에 들어온다', () => {
    const def = activities['times-of']!;
    const b = boundsOf();
    for (const p of problems) {
      const s = def.init(p, { interaction: 'drag' });
      for (const sl of def.slots(s)) {
        expect(sl.center.x - 0.5).toBeGreaterThanOrEqual(b.minX);
        expect(sl.center.x + 0.5).toBeLessThanOrEqual(b.maxX);
        expect(sl.center.y - 0.5).toBeGreaterThanOrEqual(b.minY);
        expect(sl.center.y + 0.5).toBeLessThanOrEqual(b.maxY);
      }
      for (const pc of def.pieces(s)) {
        expect(pc.home.x).toBeGreaterThanOrEqual(b.minX);
        expect(pc.home.x).toBeLessThanOrEqual(b.maxX);
        expect(pc.home.y + 0.5).toBeLessThanOrEqual(b.maxY);
      }
      for (const pl of def.plates!(s)) {
        expect(pl.center.x - pl.radius).toBeGreaterThanOrEqual(b.minX);
        expect(pl.center.x + pl.radius).toBeLessThanOrEqual(b.maxX);
        expect(pl.center.y - pl.radius).toBeGreaterThanOrEqual(b.minY);
      }
    }
  });
  test('같은 수씩 묶기의 접시 5개와 더미 25개도 들어온다', () => {
    const def = activities['make-groups']!;
    const b = boundsOf();
    const s = def.init(problems[1]!, { interaction: 'drag' });
    for (const pc of def.pieces(s)) expect(pc.home.y + 0.5).toBeLessThanOrEqual(b.maxY);
    for (const pl of def.plates!(s)) expect(pl.center.x + pl.radius).toBeLessThanOrEqual(b.maxX);
  });
});
