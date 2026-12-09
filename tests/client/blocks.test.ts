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
