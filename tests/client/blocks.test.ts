import * as THREE from 'three';
import { expect, test } from 'vitest';
import type { PieceView } from '../../src/logic/activities/contract.js';
import { COLORS, colorOf, createBlocks } from '../../src/client/view3d/blocks.js';
import type { Stage } from '../../src/client/view3d/contract.js';
import { createBlockView } from '../../src/client/view3d/views/blockView.js';

const hex = (c: THREE.Color): number => c.getHex();

test('colorOf: 기본은 종류 색, tone added는 연두색, highlight가 가장 앞선다', () => {
  expect(colorOf({ kind: 'unit' })).toBe(COLORS.unit);
  expect(colorOf({ kind: 'rod' })).toBe(COLORS.rod);
  expect(colorOf({ kind: 'unit', tone: 'added' })).toBe(COLORS.added);
  expect(colorOf({ kind: 'unit', tone: 'added', highlight: true })).toBe(COLORS.highlight);
  expect(colorOf({ kind: 'unit', highlight: true })).toBe(COLORS.highlight);
  expect(colorOf({ kind: 'unit', tone: 'added', highlight: false })).toBe(COLORS.added);
});

test('colorOf: 막대에는 tone이 먹지 않는다', () => {
  expect(colorOf({ kind: 'rod', tone: 'added' })).toBe(COLORS.rod);
  expect(colorOf({ kind: 'rod', tone: 'added', highlight: true })).toBe(COLORS.highlight);
});

// 어떤 색으로 바꿔도(COLORS.added 한 곳만 고쳐도) 통과해야 한다: 색 계열이 아니라 다른 색과 구별되는지만 본다.
test('added 색은 낱개·막대·강조·칸·배경 색과 눈에 띄게 다르다', () => {
  const dist = (a: number, b: number): number => {
    const ch = (v: number, s: number): number => (v >> s) & 0xff;
    return Math.hypot(ch(a, 16) - ch(b, 16), ch(a, 8) - ch(b, 8), ch(a, 0) - ch(b, 0));
  };
  for (const k of ['unit', 'rod', 'highlight', 'slot', 'bg'] as const) {
    expect(COLORS.added, k).not.toBe(COLORS[k]);
    expect(dist(COLORS.added, COLORS[k]), k).toBeGreaterThan(40);
  }
});

test('createBlocks.setItems: 인스턴스 색이 colorOf를 따른다', () => {
  const scene = new THREE.Scene();
  const blocks = createBlocks(scene, { unitCap: 4, rodCap: 2, shadows: false });
  blocks.setItems([
    { kind: 'unit', x: 0, y: 0 },
    { kind: 'unit', x: 1, y: 0, tone: 'added' },
    { kind: 'unit', x: 2, y: 0, tone: 'added', highlight: true },
    { kind: 'rod', x: 3, y: 0, tone: 'added' },
  ]);
  const [, rods, units] = scene.children as THREE.InstancedMesh[];
  const c = new THREE.Color();
  const got = [0, 1, 2].map((i) => (units!.getColorAt(i, c), hex(c)));
  expect(got).toEqual([COLORS.unit, COLORS.added, COLORS.highlight]);
  rods!.getColorAt(0, c);
  expect(hex(c)).toBe(COLORS.rod);
  blocks.dispose();
});
test('colorOf: counted는 막대·낱개 모두 먹고 highlight > counted > taken > added', () => {
  expect(colorOf({ kind: 'rod', tone: 'counted' })).toBe(COLORS.counted);
  expect(colorOf({ kind: 'unit', tone: 'counted' })).toBe(COLORS.counted);
  expect(colorOf({ kind: 'rod', tone: 'counted', highlight: true })).toBe(COLORS.highlight);
  expect(COLORS.counted).toBe(0xf4b183);
});

test('colorOf: highlight > taken > added > 종류', () => {
  expect(colorOf({ kind: 'unit', tone: 'taken' })).toBe(COLORS.taken);
  expect(colorOf({ kind: 'unit', tone: 'taken', highlight: true })).toBe(COLORS.highlight);
  expect(colorOf({ kind: 'unit', tone: 'added' })).toBe(COLORS.added);
  expect(colorOf({ kind: 'unit' })).toBe(COLORS.unit);
  // 막대에는 tone이 먹지 않는다(강으로 옮기는 것은 낱개뿐이다)
  expect(colorOf({ kind: 'rod', tone: 'taken' })).toBe(COLORS.rod);
});

// 값(COLORS.river·COLORS.taken)을 바꿔도 통과해야 한다: 색 계열이 아니라 서로 구별되는지만 본다.
// 덜어 낸 색은 일부러 옅은 색이라 배경·칸과는 가깝다(입체 블록의 그늘로 구별된다). 그래서 그 둘과는 비교하지 않는다.
test('강 판 색은 배경·칸과, 덜어 낸 색은 낱개·막대·연두·강조·강 판 색과 눈에 띄게 다르다', () => {
  const dist = (a: number, b: number): number => {
    const ch = (v: number, s: number): number => (v >> s) & 0xff;
    return Math.hypot(ch(a, 16) - ch(b, 16), ch(a, 8) - ch(b, 8), ch(a, 0) - ch(b, 0));
  };
  for (const k of ['bg', 'slot'] as const) expect(dist(COLORS.river, COLORS[k]), k).toBeGreaterThan(30);
  for (const k of ['unit', 'rod', 'added', 'highlight', 'river'] as const) expect(dist(COLORS.taken, COLORS[k]), k).toBeGreaterThan(40);
});

test('createBlocks.setItems: tone taken인 낱개는 COLORS.taken으로 그린다', () => {
  const scene = new THREE.Scene();
  const blocks = createBlocks(scene, { unitCap: 2, rodCap: 1, shadows: false });
  blocks.setItems([{ kind: 'unit', x: 0, y: 0 }, { kind: 'unit', x: 1, y: 0, tone: 'taken' }]);
  const units = scene.children[2] as THREE.InstancedMesh;
  const c = new THREE.Color();
  units.getColorAt(1, c);
  expect(hex(c)).toBe(COLORS.taken);
  units.getColorAt(0, c);
  expect(hex(c)).toBe(COLORS.unit);
  blocks.dispose();
});

test('createBlocks.setSlots: 몇씩 몇 묶음의 칸 45개가 모두 그려지고, 한도(64)를 넘으면 잘린다', () => {
  const scene = new THREE.Scene();
  const blocks = createBlocks(scene, { unitCap: 1, rodCap: 1, shadows: false });
  const slots = scene.children.find((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && o.geometry instanceof THREE.PlaneGeometry && o.name !== 'bands');
  if (slots === undefined) throw new Error('칸 메시가 없다');
  const centers = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i, y: 0 }));
  blocks.setSlots(centers(45));
  expect(slots.count).toBe(45);
  blocks.setSlots(centers(70));
  expect(slots.count).toBe(64);
  blocks.dispose();
});

test('createBlocks.setBands: 사각형마다 강 색 판 하나를 칸 판보다 낮게 눕혀 그리고, []이면 지운다', () => {
  const scene = new THREE.Scene();
  const blocks = createBlocks(scene, { unitCap: 1, rodCap: 1, shadows: false });
  const bands = scene.getObjectByName('bands') as THREE.InstancedMesh;
  expect(bands.count).toBe(0);
  blocks.setBands([{ x: 5.9, y: -1.1, w: 6.2, h: 2.2 }]);
  expect(bands.count).toBe(1);
  expect(hex((bands.material as THREE.MeshStandardMaterial).color)).toBe(COLORS.river);
  bands.updateMatrixWorld(true);
  const m = new THREE.Matrix4();
  bands.getMatrixAt(0, m);
  const world = new THREE.Matrix4().multiplyMatrices(bands.matrixWorld, m);
  // 판의 네 귀퉁이(로컬 ±0.5)가 월드 (x, z) = 로직 (x, y)의 사각형 귀퉁이에 온다
  const corner = (lx: number, ly: number): THREE.Vector3 => new THREE.Vector3(lx, ly, 0).applyMatrix4(world);
  const a = corner(-0.5, 0.5);
  const b = corner(0.5, -0.5);
  expect([Math.min(a.x, b.x), Math.max(a.x, b.x)]).toEqual([expect.closeTo(5.9, 5), expect.closeTo(12.1, 5)]);
  expect([Math.min(a.z, b.z), Math.max(a.z, b.z)]).toEqual([expect.closeTo(-1.1, 5), expect.closeTo(1.1, 5)]);
  // 칸 판(높이 0.01)보다 아래, 바닥(0)보다 위
  expect(a.y).toBeGreaterThan(0);
  expect(a.y).toBeLessThan(0.01);
  blocks.setBands([]);
  expect(bands.count).toBe(0);
  blocks.dispose();
  expect(scene.getObjectByName('bands')).toBeUndefined();
});

test('createBlocks.setPlates: 원판마다 tone 색·중심·반지름 배율, highlight면 테두리 하나, []이면 지운다', () => {
  const scene = new THREE.Scene();
  const blocks = createBlocks(scene, { unitCap: 1, rodCap: 1, shadows: false });
  const plates = scene.getObjectByName('plates') as THREE.InstancedMesh;
  const rims = scene.getObjectByName('plateRims') as THREE.InstancedMesh;
  expect(plates.count).toBe(0);
  blocks.setPlates([
    { center: { x: -5, y: 0 }, radius: 2.2, tone: 'reference' },
    { center: { x: 0, y: 0 }, radius: 1.7, tone: 'done', highlight: true },
    { center: { x: 4.6, y: 0 }, radius: 1.7, tone: 'open' },
  ]);
  expect(plates.count).toBe(3);
  const c = new THREE.Color();
  expect([0, 1, 2].map((i) => (plates.getColorAt(i, c), hex(c)))).toEqual([COLORS.plateRef, COLORS.plateDone, COLORS.plate]);
  const at = (m: THREE.InstancedMesh, i: number): THREE.Vector3 => {
    m.updateMatrixWorld(true);
    const local = new THREE.Matrix4();
    m.getMatrixAt(i, local);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    new THREE.Matrix4().multiplyMatrices(m.matrixWorld, local).decompose(p, new THREE.Quaternion(), s);
    return new THREE.Vector3(p.x, p.z, s.x); // 로직 (x, y)와 배율
  };
  expect(at(plates, 0).toArray()).toEqual([expect.closeTo(-5, 5), expect.closeTo(0, 5), expect.closeTo(2.2, 5)]);
  expect(rims.count).toBe(1);
  expect(at(rims, 0).x).toBeCloseTo(0, 5);
  expect(at(rims, 0).z).toBeGreaterThan(1.7); // 테두리는 원판보다 조금 크게 원판 밑에 깐다
  expect(hex((rims.material as THREE.MeshStandardMaterial).color)).toBe(COLORS.highlight);
  blocks.setPlates([]);
  expect(plates.count).toBe(0);
  expect(rims.count).toBe(0);
  blocks.dispose();
  expect(scene.getObjectByName('plates')).toBeUndefined();
  expect(scene.getObjectByName('plateRims')).toBeUndefined();
});

// 값을 바꿔도 통과해야 한다: 원판 색이 배경과, 찬 접시·기준 접시가 빈 접시와 구별되는지만 본다(찬 접시는 색만 바뀐다).
test('원판 색은 배경과, 찬 접시·기준 접시 색은 빈 접시 색과 눈에 띄게 다르고, 기준 접시는 파랗다', () => {
  const dist = (a: number, b: number): number => {
    const ch = (v: number, s: number): number => (v >> s) & 0xff;
    return Math.hypot(ch(a, 16) - ch(b, 16), ch(a, 8) - ch(b, 8), ch(a, 0) - ch(b, 0));
  };
  expect(dist(COLORS.plate, COLORS.bg)).toBeGreaterThan(20);
  expect(dist(COLORS.plateDone, COLORS.plate)).toBeGreaterThan(30);
  expect(dist(COLORS.plateRef, COLORS.plate)).toBeGreaterThan(30);
  expect(COLORS.plateRef & 0xff).toBeGreaterThan((COLORS.plateRef >> 16) & 0xff);
});

function stageWithFrame(): { stage: Stage; frame: () => void; scene: THREE.Scene } {
  const scene = new THREE.Scene();
  let cb: ((dt: number) => boolean | void) | null = null;
  const stage = {
    scene,
    canvas: { parentElement: null, addEventListener: () => {}, removeEventListener: () => {} },
    toLogic: () => ({ x: 0, y: 0 }),
    toClient: () => [0, 0] as [number, number],
    cellPx: () => 50,
    fit: () => {},
    onFrame: (f: (dt: number) => boolean | void) => {
      cb = f;
      return () => {};
    },
    invalidate: () => {},
    fps: () => 60,
    dispose: () => {},
  } as unknown as Stage;
  return { stage, frame: () => void cb?.(16), scene };
}

test('blockView: PieceView.added를 tone으로 넘겨 그린다(끄는 중이든 아니든 같은 색, added 없으면 기본색)', () => {
  const { stage, frame, scene } = stageWithFrame();
  const view = createBlockView({ bounds: () => ({ minX: 0, maxX: 1, minY: 0, maxY: 1 }) });
  view.mount(stage);
  const base: PieceView = { id: 'a', kind: 'unit', slot: null, home: { x: 0, y: 0 }, fixed: true };
  const pieces: PieceView[] = [base, { ...base, id: 'b', home: { x: 1, y: 0 }, fixed: false, added: true }];
  view.reset('k');
  view.render(pieces, []);
  frame();
  const units = scene.children[2] as THREE.InstancedMesh;
  const c = new THREE.Color();
  units.getColorAt(0, c);
  expect(hex(c)).toBe(COLORS.unit);
  units.getColorAt(1, c);
  expect(hex(c)).toBe(COLORS.added);
  view.unmount();
});
