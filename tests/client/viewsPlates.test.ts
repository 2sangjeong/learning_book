import * as THREE from 'three';
import { expect, test, vi } from 'vitest';
import { COLORS } from '../../src/client/view3d/blocks.js';
import type { Stage } from '../../src/client/view3d/contract.js';
import { createBlockView } from '../../src/client/view3d/views/blockView.js';
import { createPlatesView } from '../../src/client/view3d/views/plates.js';
import { activities } from '../../src/logic/activities/index.js';
import type { Action, ActivityDef, BaseState, PlateView, SlotView } from '../../src/logic/activities/contract.js';
import type { PlateState } from '../../src/logic/activities/plateCore.js';
import type { Problem } from '../../src/logic/problem.js';

// T47: 접시 원판(매 render 갱신)·칸 숨김(showSlots false)·접시 단위 강조(plate:{i}). 실제 메시(인스턴스 수·색·행렬 버전)로 본다.

function fakeStage() {
  const scene = new THREE.Scene();
  let cb: ((dt: number) => boolean | void) | null = null;
  const fit = vi.fn();
  const stage = {
    scene,
    canvas: { parentElement: null, addEventListener: () => {}, removeEventListener: () => {} },
    toLogic: () => ({ x: 0, y: 0 }),
    toClient: () => [0, 0] as [number, number],
    cellPx: () => 50,
    fit,
    onFrame: (f: (dt: number) => boolean | void) => {
      cb = f;
      return () => {};
    },
    invalidate: () => {},
    fps: () => 60,
    dispose: () => {},
  } as unknown as Stage;
  const mesh = (name: string): THREE.InstancedMesh => {
    const m = scene.getObjectByName(name);
    if (!(m instanceof THREE.InstancedMesh)) throw new Error(`메시가 없다: ${name}`);
    return m;
  };
  const slotMesh = (): THREE.InstancedMesh => scene.children[0] as THREE.InstancedMesh;
  const units = (): THREE.InstancedMesh => scene.children[2] as THREE.InstancedMesh;
  return { stage, fit, frame: () => void cb?.(16), mesh, slotMesh, units };
}

const hex = (m: THREE.InstancedMesh, i: number): number => {
  const c = new THREE.Color();
  m.getColorAt(i, c);
  return c.getHex();
};
/** 인스턴스 i의 월드 (x, z) = 로직 (x, y) 중심과 크기(x 방향 배율) */
const placed = (m: THREE.InstancedMesh, i: number): { x: number; y: number; scale: number } => {
  m.updateMatrixWorld(true);
  const local = new THREE.Matrix4();
  m.getMatrixAt(i, local);
  const world = new THREE.Matrix4().multiplyMatrices(m.matrixWorld, local);
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  world.decompose(p, q, s);
  return { x: p.x, y: p.z, scale: s.x };
};

const g = (k: number, m: number): Problem => ({ kind: 'groups', k, m, n: k * m, answer: m, choices: [m - 1, m, m + 1] });
const def = (t: 'make-groups' | 'skip-count' | 'build-groups' | 'times-of'): ActivityDef => activities[t] as ActivityDef;
const draw = (view: ReturnType<typeof createPlatesView>, a: ActivityDef, s: BaseState): void => view.render(a.pieces(s), a.slots(s), null, a.plates?.(s));

/** 같은 수씩 묶기: 더미의 낱개를 아직 빈 칸에 하나 놓는다 */
function putOne(a: ActivityDef, s: BaseState): BaseState {
  const piece = a.pieces(s).find((p) => p.slot === null && !p.fixed);
  const used = new Set(a.pieces(s).map((p) => p.slot));
  const slot = a.slots(s).find((x) => !used.has(x.id));
  if (piece === undefined || slot === undefined) throw new Error('놓을 낱개·칸이 없다');
  return a.reduce(s, { t: 'drop', pieceId: piece.id, at: slot.center } as Action);
}

test('render마다 setPlates·setSlots를 다시 부르고 stage.fit은 reset 뒤 첫 render에만', () => {
  const f = fakeStage();
  const view = createPlatesView();
  view.mount(f.stage);
  const a = def('make-groups');
  let s: BaseState = a.init(g(2, 3), { interaction: 'drag' });
  view.reset('groups:2x3');
  draw(view, a, s);
  const plates = f.mesh('plates');
  expect(plates.count).toBe(1);
  expect(hex(plates, 0)).toBe(COLORS.plate);
  expect(f.slotMesh().count).toBe(2);
  expect(placed(plates, 0)).toMatchObject({ x: expect.closeTo(0, 5), y: expect.closeTo(0, 5), scale: expect.closeTo(a.plates!(s)[0]!.radius, 5) });
  // 접시 0이 차면: 원판 색이 바뀌고(찬 접시), 새 접시와 그 칸이 같은 문제 안의 다음 render에서 나타난다
  s = putOne(a, s);
  draw(view, a, s);
  expect(f.mesh('plates').count).toBe(1);
  s = putOne(a, s);
  expect((s as PlateState).pieces.filter((p) => p.fixed)).toHaveLength(2);
  draw(view, a, s);
  expect(plates.count).toBe(2);
  expect(hex(plates, 0)).toBe(COLORS.plateDone);
  expect(hex(plates, 1)).toBe(COLORS.plate);
  expect(placed(plates, 1).x).toBeCloseTo(4.6, 5);
  expect(f.slotMesh().count).toBe(4);
  // 카메라는 새 문제의 첫 render에만 맞춘다
  expect(f.fit).toHaveBeenCalledTimes(1);
  view.reset('groups:3x2');
  s = a.init(g(3, 2), { interaction: 'drag' });
  draw(view, a, s);
  expect(f.fit).toHaveBeenCalledTimes(2);
  expect(plates.count).toBe(1);
  expect(f.slotMesh().count).toBe(3);
  view.unmount();
});

test('기준 접시는 COLORS.plateRef, 원판은 칸 판보다 낮고 바닥보다 높다', () => {
  const f = fakeStage();
  const view = createPlatesView();
  view.mount(f.stage);
  const a = def('times-of');
  const s = a.init(g(4, 3), { interaction: 'drag' });
  view.reset('groups:4x3');
  draw(view, a, s);
  const plates = f.mesh('plates');
  expect(plates.count).toBe(6);
  expect(hex(plates, 0)).toBe(COLORS.plateRef);
  expect(placed(plates, 0).x).toBeCloseTo(9.2, 5);
  for (let i = 1; i < 6; i++) expect(hex(plates, i)).toBe(COLORS.plate);
  plates.updateMatrixWorld(true);
  f.slotMesh().updateMatrixWorld(true);
  const height = (m: THREE.InstancedMesh): number => {
    const local = new THREE.Matrix4();
    m.getMatrixAt(0, local);
    return new THREE.Vector3().applyMatrix4(new THREE.Matrix4().multiplyMatrices(m.matrixWorld, local)).y;
  };
  expect(height(plates)).toBeGreaterThan(0);
  expect(height(plates)).toBeLessThan(height(f.slotMesh()));
  view.unmount();
});

test('showSlots false 접시의 칸은 setSlots에 넘기지 않는다', () => {
  const f = fakeStage();
  const view = createPlatesView();
  view.mount(f.stage);
  const a = def('build-groups');
  const s = a.init(g(3, 4), { interaction: 'drag' });
  expect(a.slots(s)).toHaveLength(45);
  view.reset('groups:3x4');
  draw(view, a, s);
  expect(f.slotMesh().count).toBe(0); // 몇씩 몇 묶음: 칸 표시 없음
  expect(f.mesh('plates').count).toBe(5); // 원판은 그린다
  // 블록은 보이지 않는 칸에 그대로 붙는다
  const s2 = putOne(a, s);
  draw(view, a, s2);
  for (let i = 0; i < 30; i++) f.frame(); // 움직임(250ms)이 끝날 때까지
  expect(view.piecePos?.('u0')).toEqual(a.slots(s)[0]!.center);
  // 섞인 경우: 칸 숨김 접시의 칸만 빠지고, 칸 표시 접시와 접시가 아닌 칸은 그린다
  const slots: SlotView[] = [
    { id: 'p0s0', center: { x: 0, y: 0 }, zone: 'plate:0' },
    { id: 'p1s0', center: { x: 4.6, y: 0 }, zone: 'plate:1' },
    { id: 'x0', center: { x: 9, y: 0 }, zone: 'other' },
  ];
  const discs: PlateView[] = [
    { id: 'plate:0', center: { x: 0, y: 0 }, radius: 1.7, tone: 'open', showSlots: false },
    { id: 'plate:1', center: { x: 4.6, y: 0 }, radius: 1.7, tone: 'open', showSlots: true },
  ];
  view.reset('mixed');
  view.render([], slots, null, discs);
  expect(f.slotMesh().count).toBe(2);
  expect(placed(f.slotMesh(), 0).x).toBeCloseTo(4.6, 5);
  expect(placed(f.slotMesh(), 1).x).toBeCloseTo(9, 5);
  view.unmount();
});

test('countTogether 강조 id plate:1 → 그 접시 블록 전부 강조, 끝나면 끔', async () => {
  const f = fakeStage();
  const view = createPlatesView();
  view.mount(f.stage);
  const a = def('skip-count');
  const s = a.init({ kind: 'groups', k: 2, m: 3, n: 6, answer: 6, choices: [4, 6, 8] }, { interaction: 'drag' });
  view.reset('groups:2x3');
  draw(view, a, s);
  f.frame();
  const lit = (): number[] => [0, 1, 2, 3, 4, 5].filter((i) => hex(f.units(), i) === COLORS.highlight);
  expect(lit()).toEqual([]);
  expect(f.mesh('plateRims').count).toBe(0);
  let next: () => void = () => {};
  const playing = view.play({ t: 'countTogether', spoken: ['넷'], highlight: ['plate:1'] }, () => new Promise<void>((r) => (next = r)));
  f.frame();
  expect(lit()).toEqual([2, 3]); // g1u0, g1u1 (접시 1의 블록 둘)
  const rims = f.mesh('plateRims');
  expect(rims.count).toBe(1); // 원판 테두리
  expect(placed(rims, 0).x).toBeCloseTo(4.6, 5);
  expect(placed(rims, 0).scale).toBeGreaterThan(a.plates!(s)[1]!.radius);
  next();
  await playing;
  f.frame();
  expect(lit()).toEqual([]);
  expect(rims.count).toBe(0);
  view.unmount();
});

test('highlight 효과 plate:ref → 기준 접시의 블록 k개만, 일반 조각 id는 그대로 강조된다', async () => {
  vi.useFakeTimers();
  try {
    const f = fakeStage();
    const view = createPlatesView();
    view.mount(f.stage);
    const a = def('times-of');
    const s = a.init(g(3, 2), { interaction: 'drag' });
    view.reset('groups:3x2');
    draw(view, a, s);
    const n = a.pieces(s).length; // 기준 3 + 더미 6
    const lit = (): number[] => Array.from({ length: n }, (_, i) => i).filter((i) => hex(f.units(), i) === COLORS.highlight);
    const ref = view.play({ t: 'highlight', ids: ['plate:ref'] });
    f.frame();
    expect(lit()).toEqual([0, 1, 2]);
    expect(f.mesh('plateRims').count).toBe(1);
    expect(placed(f.mesh('plateRims'), 0).x).toBeCloseTo(9.2, 5);
    await vi.runAllTimersAsync();
    await ref;
    f.frame();
    expect(lit()).toEqual([]);
    const plain = view.play({ t: 'highlight', ids: ['u0'] });
    f.frame();
    expect(lit()).toEqual([3]); // 더미 첫 낱개
    expect(f.mesh('plateRims').count).toBe(0);
    await vi.runAllTimersAsync();
    await plain;
    view.unmount();
  } finally {
    vi.useRealTimers();
  }
});

test('1–3권 뷰: plates가 없으면 setPlates([]) 한 번, 칸·카메라 동작은 지금과 같다', () => {
  const f = fakeStage();
  const view = createBlockView({ bounds: () => ({ minX: 0, maxX: 4, minY: 0, maxY: 1 }) });
  view.mount(f.stage);
  const plates = f.mesh('plates');
  const slotsA: SlotView[] = [0, 1].map((i) => ({ id: 'f' + i, center: { x: i, y: 0 }, zone: 'frame' }));
  const slotsB: SlotView[] = [0, 1, 2].map((i) => ({ id: 'f' + i, center: { x: i, y: 0 }, zone: 'frame' }));
  const v0 = plates.instanceMatrix.version;
  view.reset('add:1+1');
  view.render([], slotsA);
  const v1 = plates.instanceMatrix.version;
  expect(v1).toBeGreaterThan(v0); // 새 문제의 첫 render에 원판을 지운다(setPlates([]))
  expect(plates.count).toBe(0);
  expect(f.slotMesh().count).toBe(2);
  const slotVersion = f.slotMesh().instanceMatrix.version;
  view.render([], slotsB, null);
  // 푸는 도중의 render는 칸·원판·카메라를 건드리지 않는다(지금과 같다)
  expect(plates.instanceMatrix.version).toBe(v1);
  expect(f.slotMesh().instanceMatrix.version).toBe(slotVersion);
  expect(f.slotMesh().count).toBe(2);
  expect(f.fit).toHaveBeenCalledTimes(1);
  view.unmount();
});
