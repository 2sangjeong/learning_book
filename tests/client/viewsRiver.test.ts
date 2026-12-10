import * as THREE from 'three';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Action, PieceView, SceneRect } from '../../src/logic/activities/contract.js';
import { breakTen } from '../../src/logic/activities/breakTen.js';
import { createFrame } from '../../src/logic/activities/frame.js';
import { takeAway } from '../../src/logic/activities/takeAway.js';
import type { SubProblem } from '../../src/logic/problem.js';
import { COLORS } from '../../src/client/view3d/blocks.js';
import type { Bounds, Stage } from '../../src/client/view3d/contract.js';
import { riverBand, UNBUNDLE_MS } from '../../src/client/view3d/views/blockView.js';
import { createBreakTenView } from '../../src/client/view3d/views/breakTen.js';
import { createRiverView } from '../../src/client/view3d/views/river.js';

// 블록 뷰가 setBands에 넘긴 값을 그대로 모은다(그리기는 진짜 createBlocks가 한다).
const bandCalls = vi.hoisted(() => [] as SceneRect[][]);
vi.mock('../../src/client/view3d/blocks.js', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../src/client/view3d/blocks.js')>();
  return {
    ...m,
    createBlocks: (...args: Parameters<typeof m.createBlocks>) => {
      const b = m.createBlocks(...args);
      return { ...b, setBands: (r: SceneRect[]) => (bandCalls.push(r), b.setBands(r)) };
    },
  };
});

type Listener = (e: unknown) => void;
/** 화면 좌표 = 로직 좌표인 가짜 무대. frame(ms)로 프레임을 직접 돌린다. */
function fakeStage() {
  const listeners = new Map<string, Listener>();
  let cb: ((dt: number) => boolean | void) | null = null;
  const fits: Bounds[] = [];
  const stage = {
    scene: new THREE.Scene(),
    canvas: { parentElement: null, addEventListener: (t: string, l: Listener) => listeners.set(t, l), removeEventListener: (t: string) => listeners.delete(t), setPointerCapture: () => {} },
    toLogic: (x: number, y: number) => ({ x, y }),
    toClient: (x: number, y: number) => [x, y] as [number, number],
    cellPx: () => 50,
    fit: (b: Bounds) => fits.push(b),
    onFrame: (f: (dt: number) => boolean | void) => {
      cb = f;
      return () => {};
    },
    invalidate: () => {},
    fps: () => 60,
    dispose: () => {},
  };
  const pointer = (type: string, pointerId: number, x: number, y: number): void =>
    (listeners.get(type) as Listener)({ button: 0, pointerId, clientX: x, clientY: y, preventDefault: () => {} });
  /** ms만큼 16ms 프레임을 돌린다 */
  const frames = (ms: number): void => {
    for (let t = 0; t < ms; t += 16) cb?.(16);
  };
  return { stage: stage as unknown as Stage, scene: stage.scene, pointer, frames, fits };
}

afterEach(() => {
  bandCalls.length = 0;
});

const sub27: SubProblem = { kind: 'sub', a: 27, b: 5, diff: 22, choices: [21, 22, 23] };
const sub23: SubProblem = { kind: 'sub', a: 23, b: 5, diff: 18, choices: [17, 18, 19], tensChoices: [0, 1, 2], onesChoices: [7, 8, 9] };
const meshes = (scene: THREE.Scene) => {
  const [, rods, units] = scene.children as THREE.InstancedMesh[];
  return { rods: rods as THREE.InstancedMesh, units: units as THREE.InstancedMesh };
};

describe('강 판', () => {
  test('riverBand: 강 칸들의 바깥 사각형(칸 가장자리 = 중심 ± 0.5)에 0.6 여유를 둔 판, 강 칸이 없으면 null', () => {
    const five = takeAway.slots(takeAway.init(sub27, { interaction: 'drag' })); // 강 칸 x 7..11, y 0
    expect(riverBand(five)).toEqual({ x: expect.closeTo(5.9, 9), y: expect.closeTo(-1.1, 9), w: expect.closeTo(6.2, 9), h: expect.closeTo(2.2, 9) });
    const seven = takeAway.slots(takeAway.init({ kind: 'sub', a: 28, b: 7, diff: 21, choices: [20, 21, 22] }, { interaction: 'drag' })); // 두 줄(y 0, 1)
    expect(riverBand(seven)?.h).toBeCloseTo(3.2, 9);
    expect(riverBand(createFrame('f', { x: 0, y: 0 }))).toBeNull();
  });

  test('render: zone river 칸이 있으면 바깥 사각형 + 0.6 여유의 판 하나를 setBands에 넘긴다(없으면 [])', () => {
    const s = fakeStage();
    const view = createRiverView();
    view.mount(s.stage);
    view.reset('k');
    const st = takeAway.init(sub27, { interaction: 'drag' });
    view.render(takeAway.pieces(st), takeAway.slots(st));
    expect(bandCalls).toEqual([[riverBand(takeAway.slots(st))]]);
    // 판이 화면 밖으로 잘리지 않게 맞출 범위에 판이 들어간다
    const fit = s.fits.at(-1) as Bounds;
    expect(fit.maxX).toBeGreaterThanOrEqual(12.1 - 1e-9);
    expect(fit.minY).toBeLessThanOrEqual(-1.1 + 1e-9);
    // 칸이 같은 문제 안에서는 다시 넘기지 않고, 새 문제(reset)에서 강 칸이 없으면 []를 넘긴다
    view.render(takeAway.pieces(st), takeAway.slots(st));
    expect(bandCalls).toHaveLength(1);
    view.reset('k2');
    view.render([], createFrame('f', { x: 0, y: 0 }));
    expect(bandCalls.at(-1)).toEqual([]);
    expect((s.scene.getObjectByName('bands') as THREE.InstancedMesh).count).toBe(0);
    view.unmount();
  });

  test('render: takenAway인 낱개는 COLORS.taken, 나머지는 기본 색으로 그린다', () => {
    const s = fakeStage();
    const view = createRiverView();
    view.mount(s.stage);
    view.reset('k');
    const st = takeAway.init(sub27, { interaction: 'drag' });
    const moved = takeAway.reduce(st, { t: 'drop', pieceId: 'a6', at: { x: 7, y: 0 } });
    expect(takeAway.pieces(moved).find((p) => p.id === 'a6')?.takenAway).toBe(true);
    view.render(takeAway.pieces(moved), takeAway.slots(moved));
    s.frames(16);
    const { units } = meshes(s.scene);
    const ids = takeAway.pieces(moved).filter((p) => p.kind === 'unit').map((p) => p.id);
    const c = new THREE.Color();
    const colorOfId = (id: string): number => (units.getColorAt(ids.indexOf(id), c), c.getHex());
    expect(colorOfId('a6')).toBe(COLORS.taken);
    expect(colorOfId('a0')).toBe(COLORS.unit);
    view.unmount();
  });
});

describe('막대 누르기(tappable)', () => {
  function breakTenView() {
    const s = fakeStage();
    const view = createBreakTenView();
    const sent: Action[] = [];
    view.mount(s.stage);
    view.onIntent((a) => sent.push(a));
    view.reset('k');
    const st = breakTen.init(sub23, { interaction: 'drag' }); // r0 (-2, 0.5), r1 (-3.5, 0.5), a0..a2는 f0..f2
    view.render(breakTen.pieces(st), breakTen.slots(st));
    s.frames(16);
    return { s, view, sent };
  }

  test('tappable이 참인 고정 막대를 누르고 떼면 {t:"tap"}, 끌면(0.6칸 넘게) 아무것도 보내지 않는다', () => {
    const { s, view, sent } = breakTenView();
    // 막대는 길이 어디를 눌러도 된다(가운데 y 0.5에서 3칸 위)
    s.pointer('pointerdown', 1, -2, 3.5);
    s.pointer('pointerup', 1, -2.1, 3.6);
    expect(sent).toEqual([{ t: 'tap', pieceId: 'r0' }]);
    s.pointer('pointerdown', 2, -3.5, 0.5);
    s.pointer('pointermove', 2, -3.5, 1.5);
    s.pointer('pointerup', 2, -3.5, 1.5);
    expect(sent).toHaveLength(1);
    // 낱개는 그대로 끈다
    s.pointer('pointerdown', 3, 0, 0);
    s.pointer('pointermove', 3, 7, 0);
    s.pointer('pointerup', 3, 7, 0);
    expect(sent.at(-1)).toEqual(expect.objectContaining({ t: 'drop', pieceId: 'a0' }));
    view.unmount();
  });

  test('tappable이 없는 강 뷰(take-away)에서는 막대를 눌러도 아무것도 보내지 않는다', () => {
    const s = fakeStage();
    const view = createRiverView();
    const sent: Action[] = [];
    view.mount(s.stage);
    view.onIntent((a) => sent.push(a));
    view.reset('k');
    const st = takeAway.init(sub27, { interaction: 'drag' });
    view.render(takeAway.pieces(st), takeAway.slots(st));
    s.pointer('pointerdown', 1, -2, 0.5);
    s.pointer('pointerup', 1, -2, 0.5);
    expect(sent).toEqual([]);
    view.unmount();
  });

  test('낱개를 끄는 중 두 번째 손가락으로 막대를 눌러도 tap을 보내지 않는다', () => {
    const { s, view, sent } = breakTenView();
    s.pointer('pointerdown', 1, 0, 0); // a0을 잡는다
    s.pointer('pointermove', 1, 3, 0);
    s.pointer('pointerdown', 2, -2, 0.5); // 두 번째 손가락: 막대
    s.pointer('pointerup', 2, -2, 0.5);
    expect(sent).toEqual([]);
    s.pointer('pointerup', 1, 7, 0);
    expect(sent).toEqual([expect.objectContaining({ t: 'drop', pieceId: 'a0' })]);
    view.unmount();
  });
});

describe('막대 풀기 움직임', () => {
  test('from이 있는 새 조각은 from에서 나타나 칸으로 움직이고, unbundle 재생은 막대 유령을 지우고 그 조각들이 멈출 때 끝난다', async () => {
    const s = fakeStage();
    const view = createBreakTenView();
    view.mount(s.stage);
    view.reset('k');
    const s0 = breakTen.init(sub23, { interaction: 'drag' });
    view.render(breakTen.pieces(s0), breakTen.slots(s0));
    s.frames(16);
    expect(meshes(s.scene).rods.count).toBe(2);
    const s1 = breakTen.reduce(s0, { t: 'tap', pieceId: 'r0' });
    const e = s1.effects.at(-1);
    if (e?.t !== 'unbundle') throw new Error('unbundle 효과가 없다');
    const born = breakTen.pieces(s1).filter((p) => p.from !== undefined) as Array<PieceView & { from: { x: number; y: number } }>;
    expect(born.map((p) => p.id)).toEqual(e.pieceIds);
    view.render(breakTen.pieces(s1), breakTen.slots(s1));
    // 그리자마자(프레임 전) 칸이 아니라 from에 있다: 칸에서 한 번 번쩍이지 않는다
    for (const p of born) expect(view.piecePos?.(p.id)).toEqual(p.from);
    expect(view.piecePos?.('r0')).toBeNull(); // 풀린 막대는 낱개들로 바뀌어 더는 그리지 않는다
    s.frames(16);
    expect(meshes(s.scene).rods.count).toBe(1);
    let done = false;
    const playing = view.play(e).then(() => {
      done = true;
    });
    s.frames(UNBUNDLE_MS / 2);
    await Promise.resolve();
    expect(done).toBe(false);
    const mid = view.piecePos?.('u0') as { x: number; y: number };
    const from0 = born[0]?.from as { x: number; y: number };
    expect(mid).not.toEqual(from0);
    expect(mid).not.toEqual({ x: 0, y: 2.5 });
    s.frames(UNBUNDLE_MS / 2 + 32);
    await playing;
    expect(done).toBe(true);
    // 칸 순서 g0…g9: u0은 g0 (0, 2.5), u9는 g9 (4, 3.5)
    expect(view.piecePos?.('u0')).toEqual({ x: 0, y: 2.5 });
    expect(view.piecePos?.('u9')).toEqual({ x: 4, y: 3.5 });
    expect(meshes(s.scene).rods.count).toBe(1);
    expect(meshes(s.scene).units.count).toBe(13);
    view.unmount();
  });

  test('unbundle 재생이 늦게 와도(앞 효과가 재생 중) 풀린 막대는 낱개와 함께 그려지지 않는다', () => {
    const s = fakeStage();
    const view = createBreakTenView();
    view.mount(s.stage);
    view.reset('k');
    const s0 = breakTen.init(sub23, { interaction: 'drag' });
    view.render(breakTen.pieces(s0), breakTen.slots(s0));
    const s1 = breakTen.reduce(s0, { t: 'tap', pieceId: 'r1' }); // 어느 막대든 풀 수 있다
    view.render(breakTen.pieces(s1), breakTen.slots(s1));
    s.frames(UNBUNDLE_MS + 400);
    expect(meshes(s.scene).rods.count).toBe(1);
    expect(view.piecePos?.('r1')).toBeNull();
    expect(view.piecePos?.('r0')).toEqual({ x: -2, y: 0.5 });
    expect(view.piecePos?.('u0')).toEqual({ x: 0, y: 2.5 });
    view.unmount();
  });

  test('새 문제(reset) 뒤 첫 render에서는 from이 있어도 칸에서 바로 그린다', () => {
    const s = fakeStage();
    const view = createBreakTenView();
    view.mount(s.stage);
    const s1 = breakTen.reduce(breakTen.init(sub23, { interaction: 'drag' }), { t: 'tap', pieceId: 'r0' });
    view.reset('k');
    view.render(breakTen.pieces(s1), breakTen.slots(s1));
    expect(view.piecePos?.('u0')).toEqual({ x: 0, y: 2.5 });
    view.unmount();
  });
});
