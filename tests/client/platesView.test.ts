import { describe, expect, test } from 'vitest';
import { activities } from '../../src/logic/activities/index.js';
import type { Action } from '../../src/logic/activities/contract.js';
import { MAX_PLATES, PLATE_PITCH, REF_CENTER, pileHome, plateCenter, plateView, type PlateState } from '../../src/logic/activities/plateCore.js';
import { ROD_LENGTH } from '../../src/logic/activities/geometry.js';
import type { Problem } from '../../src/logic/problem.js';
import { boundsOf, isSkipPiece } from '../../src/client/view3d/views/plates.js';

const problems: Problem[] = [
  { kind: 'groups', k: 2, m: 2, n: 4, answer: 2, choices: [1, 2, 3] },
  { kind: 'groups', k: 5, m: 5, n: 25, answer: 5, choices: [4, 5, 6] },
  { kind: 'groups', k: 4, m: 3, n: 12, answer: 3, choices: [2, 3, 4] },
];
const inside = (b: ReturnType<typeof boundsOf>, x: number, y: number, r = 0): boolean => x - r >= b.minX && x + r <= b.maxX && y - r >= b.minY && y + r <= b.maxY;

describe('접시 뷰의 화면 범위(활동의 최대 배치)', () => {
  const MAX_DISC = plateView('max', plateCenter(0), 9, 'open', false).radius;
  test('몇의 몇 배: 범위는 접시 줄 위의 기준 접시부터 접시 5개 오른쪽 끝, 더미 4줄 아래까지 덮는다', () => {
    const def = activities['times-of']!;
    const s = def.init(problems[0]!, { interaction: 'drag' });
    const b = boundsOf(def.pieces(s), def.slots(s));
    expect(b.minX).toBeCloseTo(-MAX_DISC, 5);
    expect(b.minY).toBeLessThanOrEqual(REF_CENTER.y - MAX_DISC);
    expect(b.maxX).toBeGreaterThan((MAX_PLATES - 1) * PLATE_PITCH);
    expect(b.maxY).toBeGreaterThan(6); // 더미 4줄의 마지막 줄(y 6)
  });
  test('기준 접시가 없는 접시 활동(같은 수씩 묶기·뛰어 세기·몇씩 몇 묶음)은 접시 0의 원판 왼쪽 끝에서 시작한다(기준 접시 자리를 비우지 않는다)', () => {
    for (const t of ['make-groups', 'build-groups'] as const) {
      const def = activities[t]!;
      const s = def.init(problems[2]!, { interaction: 'drag' });
      const b = boundsOf(def.pieces(s), def.slots(s));
      expect(b.minX, t).toBeCloseTo(-MAX_DISC, 5);
      expect(b.minY, t).toBeCloseTo(-MAX_DISC, 5); // 기준 접시가 없으면 위쪽도 접시 줄 원판 끝
    }
    const skip = activities['skip-count']!;
    const s = skip.init({ kind: 'groups', k: 5, m: 3, n: 15, answer: 15, choices: [] }, { interaction: 'drag' });
    expect(boundsOf(skip.pieces(s), skip.slots(s))).toEqual(boundsOf());
    expect(boundsOf().minX).toBeCloseTo(-MAX_DISC, 5);
    expect(boundsOf().minY).toBeCloseTo(-MAX_DISC, 5);
    // 같은 활동이면 문제가 달라도 범위가 같다(카메라가 문제마다 움직이지 않는다)
    const mg = activities['make-groups']!;
    const sizes = problems.map((p) => mg.init(p, { interaction: 'drag' })).map((x) => boundsOf(mg.pieces(x), mg.slots(x)));
    for (const b of sizes) expect(b).toEqual(sizes[0]);
    const to = activities['times-of']!;
    const refSizes = problems.map((p) => to.init(p, { interaction: 'drag' })).map((x) => boundsOf(to.pieces(x), to.slots(x)));
    for (const b of refSizes) expect(b).toEqual(refSizes[0]);
  });
  test('몇의 몇 배: 문제가 달라도(k·m 최소·최대) 모든 칸·조각 자리·원판이 같은 범위 안에 들어온다', () => {
    const def = activities['times-of']!;
    for (const p of problems) {
      const s = def.init(p, { interaction: 'drag' });
      const b = boundsOf(def.pieces(s), def.slots(s));
      for (const sl of def.slots(s)) expect(inside(b, sl.center.x, sl.center.y, 0.5), sl.id).toBe(true);
      for (const pc of def.pieces(s)) expect(inside(b, pc.home.x, pc.home.y, 0.5), pc.id).toBe(true);
      for (const pl of def.plates!(s)) expect(inside(b, pl.center.x, pl.center.y, pl.radius), pl.id).toBe(true);
    }
  });
  test('같은 수씩 묶기: m=5를 모두 채워 접시 5개가 보이는 상태에서도 접시·칸·조각이 범위 안에 들어온다', () => {
    const def = activities['make-groups']!;
    let s = def.init(problems[1]!, { interaction: 'drag' }) as PlateState;
    for (let i = 0; i < 25; i++) {
      const piece = def.pieces(s).find((p) => p.slot === null && !p.fixed)!;
      const slot = def.slots(s).find((x) => !def.pieces(s).some((p) => p.slot === x.id))!;
      s = def.reduce(s, { t: 'drop', pieceId: piece.id, at: slot.center } as Action) as PlateState;
    }
    expect(def.plates!(s)).toHaveLength(5);
    expect(def.plates!(s).every((v) => v.tone === 'done')).toBe(true);
    const b = boundsOf(def.pieces(s), def.slots(s));
    for (const pl of def.plates!(s)) expect(inside(b, pl.center.x, pl.center.y, pl.radius), pl.id).toBe(true);
    for (const sl of def.slots(s)) expect(inside(b, sl.center.x, sl.center.y, 0.5), sl.id).toBe(true);
    for (const pc of def.pieces(s)) expect(inside(b, pc.home.x, pc.home.y, 0.5), pc.id).toBe(true);
  });
  test('몇씩 몇 묶음: 9칸 접시 5개·칸 45개·더미 n+3(최대 28)·원판이 모두 같은 범위 안에 들어온다', () => {
    const def = activities['build-groups']!;
    for (const p of problems.filter((q) => q.kind === 'groups' && q.n <= 25)) {
      const s = def.init(p, { interaction: 'drag' });
      const b = boundsOf(def.pieces(s), def.slots(s));
      expect(def.slots(s)).toHaveLength(45);
      for (const sl of def.slots(s)) expect(inside(b, sl.center.x, sl.center.y, 0.5), sl.id).toBe(true);
      for (const pc of def.pieces(s)) expect(inside(b, pc.home.x, pc.home.y, 0.5), pc.id).toBe(true);
      for (const pl of def.plates!(s)) expect(inside(b, pl.center.x, pl.center.y, pl.radius), pl.id).toBe(true);
    }
  });
  test('뛰어 세기 10씩 막대(y 방향으로 길다)도 범위 안에 들어오고, 막대가 없으면 범위는 그대로다', () => {
    const def = activities['skip-count']!;
    const rods = def.pieces(def.init({ kind: 'groups', k: 10, m: 3, n: 30, answer: 30, choices: [] }, { interaction: 'drag' }));
    const b = boundsOf(rods);
    for (const r of rods) {
      expect(r.home.y - ROD_LENGTH / 2).toBeGreaterThanOrEqual(b.minY);
      expect(r.home.y + ROD_LENGTH / 2).toBeLessThanOrEqual(b.maxY);
      expect(r.home.x).toBeGreaterThanOrEqual(b.minX);
      expect(r.home.x).toBeLessThanOrEqual(b.maxX);
    }
    const plain = def.pieces(def.init({ kind: 'groups', k: 5, m: 2, n: 10, answer: 10, choices: [] }, { interaction: 'drag' }));
    expect(boundsOf(plain)).toEqual(boundsOf());
  });
  test('뛰어 세기 10씩 막대 묶음은 뛰어 세기 최대 배치(화면 범위, 기준 접시 없음)의 가로 가운데에 1.5칸 간격으로 놓인다', () => {
    const def = activities['skip-count']!;
    for (const m of [2, 3]) {
      const s = def.init({ kind: 'groups', k: 10, m, n: 10 * m, answer: 10 * m, choices: [] }, { interaction: 'drag' });
      const rods = def.pieces(s);
      const b = boundsOf(rods, def.slots(s));
      const xs = rods.map((r) => r.home.x);
      expect(xs.reduce((s, x) => s + x, 0) / xs.length).toBeCloseTo((b.minX + b.maxX) / 2, 5);
      xs.slice(1).forEach((x, i) => expect(x - (xs[i] as number)).toBeCloseTo(1.5, 5));
    }
  });
  test('더미 첫 줄 블록의 뒤쪽 가장자리는 가장 큰 원판(9칸)의 앞 가장자리보다 1.0 넘게 앞에 있다(화면에서 겹치지 않게)', () => {
    const disc = plateView('max', plateCenter(0), 9, 'open', false);
    expect(pileHome(0).y - 0.5 - (disc.center.y + disc.radius)).toBeGreaterThanOrEqual(1.0);
    expect(boundsOf().maxY).toBeGreaterThanOrEqual(pileHome(27).y + 0.5); // 더미 4줄 끝까지 카메라 범위 안
  });
  test('누를 수 있는 조각은 뛰어 세기의 접시 블록과 막대뿐이다(더미 낱개·기준 블록은 아니다)', () => {
    expect(['g0u0', 'g2u1', 'r0', 'r2'].every(isSkipPiece)).toBe(true);
    expect(['u0', 'b0'].some(isSkipPiece)).toBe(false);
  });
});
