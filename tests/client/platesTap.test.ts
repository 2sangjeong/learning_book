import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { activities } from '../../src/logic/activities/index.js';
import type { Action, ActivityDef, BaseState } from '../../src/logic/activities/contract.js';
import { pileHome, plateCenter, plateSlots } from '../../src/logic/activities/plateCore.js';
import type { Stage } from '../../src/client/view3d/contract.js';
import { createPlatesView, createSkipCountView, skipPieceOfPlate } from '../../src/client/view3d/views/plates.js';
import { viewFactories } from '../../src/client/view3d/views/index.js';

// 최종 검토: 뛰어 세기는 원판 안 어디를 눌러도 그 접시를 센다(블록 가까이만이 아니다). 다른 접시 활동의 끌기·누르기는 그대로다.

type Listener = (e: unknown) => void;
/** 화면 좌표 = 로직 좌표인 가짜 무대(cellPx 50: 잡기 반경 = max(0.75, 44/50) = 0.88칸). */
function fakeStage() {
  const listeners = new Map<string, Listener>();
  const stage = {
    scene: new THREE.Scene(),
    canvas: { parentElement: null, addEventListener: (t: string, l: Listener) => listeners.set(t, l), removeEventListener: (t: string) => listeners.delete(t), setPointerCapture: () => {} },
    toLogic: (x: number, y: number) => ({ x, y }),
    toClient: (x: number, y: number) => [x, y] as [number, number],
    cellPx: () => 50,
    fit: () => {},
    onFrame: () => () => {},
    invalidate: () => {},
    fps: () => 60,
    dispose: () => {},
  };
  const pointer = (type: string, pointerId: number, x: number, y: number): void =>
    (listeners.get(type) as Listener)({ button: 0, pointerId, clientX: x, clientY: y, preventDefault: () => {} });
  /** 한 자리에서 누르고 뗀다 */
  const click = (x: number, y: number): void => {
    pointer('pointerdown', 1, x, y);
    pointer('pointerup', 1, x, y);
  };
  return { stage: stage as unknown as Stage, pointer, click };
}

const def = (t: 'make-groups' | 'skip-count' | 'times-of'): ActivityDef => activities[t] as ActivityDef;

function mounted(view: ReturnType<typeof createPlatesView>, a: ActivityDef, s: BaseState) {
  const f = fakeStage();
  const sent: Action[] = [];
  view.mount(f.stage);
  view.onIntent((x) => sent.push(x));
  view.reset('groups');
  view.render(a.pieces(s), a.slots(s), null, a.plates?.(s));
  return { ...f, sent };
}

describe('뛰어 세기: 원판 안 누르기', () => {
  const a = def('skip-count');
  const s = a.init({ kind: 'groups', k: 2, m: 3, n: 6, answer: 6, choices: [4, 6, 8] }, { interaction: 'drag' });
  const disc = a.plates!(s)[1]!; // 접시 1: 중심 (4.6, 0), 2칸 접시 반지름 1.7
  const rim = { x: disc.center.x, y: disc.center.y + 0.9 * disc.radius };

  test('원판 id → 그 접시의 첫 블록(기준 접시·모르는 id는 null)', () => {
    expect(skipPieceOfPlate('plate:0')).toBe('g0u0');
    expect(skipPieceOfPlate('plate:4')).toBe('g4u0');
    expect(skipPieceOfPlate('plate:ref')).toBeNull();
    expect(skipPieceOfPlate('p0s0')).toBeNull();
  });

  test('뷰 등록: skip-count만 원판 누르기 뷰를 쓴다', () => {
    expect(viewFactories['skip-count']).toBe(createSkipCountView);
    for (const t of ['make-groups', 'build-groups', 'times-of'] as const) expect(viewFactories[t]).toBe(createPlatesView);
  });

  test('블록에서 먼 원판 가장자리 가까이를 누르면 그 접시의 tap(g1u0)', () => {
    const nearest = Math.min(...plateSlots(1, 2).map((sl) => Math.hypot(sl.center.x - rim.x, sl.center.y - rim.y)));
    expect(nearest).toBeGreaterThan(0.88); // 블록 잡기 반경 밖이다
    const f = mounted(createSkipCountView(), a, s);
    f.click(rim.x, rim.y);
    expect(f.sent).toEqual([{ t: 'tap', pieceId: 'g1u0' }]);
  });

  test('원판 바로 밖, 원판 사이 빈 곳은 아무 일도 없다', () => {
    const f = mounted(createSkipCountView(), a, s);
    f.click(disc.center.x, disc.center.y + disc.radius + 0.1);
    f.click((plateCenter(0).x + plateCenter(1).x) / 2, 0);
    expect(f.sent).toEqual([]);
  });

  test('블록 가까이는 지금처럼 그 블록의 tap, 원판 안이라도 손가락이 멀리 움직이면 tap이 아니다', () => {
    const f = mounted(createSkipCountView(), a, s);
    const b = plateSlots(1, 2)[1]!.center;
    f.click(b.x, b.y);
    expect(f.sent).toEqual([{ t: 'tap', pieceId: 'g1u1' }]);
    f.pointer('pointerdown', 2, rim.x, rim.y);
    f.pointer('pointerup', 2, rim.x + 1, rim.y);
    expect(f.sent).toHaveLength(1);
  });

  test('10씩(막대, 원판 없음)은 원판 누르기가 없고 막대 누르기는 그대로', () => {
    const s10 = a.init({ kind: 'groups', k: 10, m: 2, n: 20, answer: 20, choices: [10, 20, 30] }, { interaction: 'drag' });
    expect(a.plates!(s10)).toEqual([]);
    const f = mounted(createSkipCountView(), a, s10);
    const r0 = a.pieces(s10)[0]!.home;
    f.click(r0.x, r0.y + 1);
    expect(f.sent).toEqual([{ t: 'tap', pieceId: 'r0' }]);
  });
});

describe('다른 접시 활동은 원판 누르기가 없다(끌기 그대로)', () => {
  test('같은 수씩 묶기: 원판 안 빈 곳을 눌러도 아무 일 없고, 더미 낱개는 끌어 칸에 놓인다', () => {
    const a = def('make-groups');
    const s = a.init({ kind: 'groups', k: 2, m: 3, n: 6, answer: 3, choices: [2, 3, 4] }, { interaction: 'drag' });
    const disc = a.plates!(s)[0]!;
    const f = mounted(createPlatesView(), a, s);
    f.click(disc.center.x, disc.center.y + 0.9 * disc.radius);
    expect(f.sent).toEqual([]);
    const from = pileHome(0);
    const to = plateSlots(0, 2)[0]!.center;
    f.pointer('pointerdown', 1, from.x, from.y);
    f.pointer('pointermove', 1, to.x, to.y);
    f.pointer('pointerup', 1, to.x, to.y);
    expect(f.sent).toEqual([{ t: 'drop', pieceId: 'u0', at: { x: to.x, y: to.y } }]);
  });

  test('몇의 몇 배: 기준 접시·빈 접시 원판을 눌러도 아무 일 없다', () => {
    const a = def('times-of');
    const s = a.init({ kind: 'groups', k: 3, m: 2, n: 6, answer: 2, choices: [1, 2, 3] }, { interaction: 'drag' });
    const f = mounted(createPlatesView(), a, s);
    for (const d of a.plates!(s)) f.click(d.center.x, d.center.y + 0.9 * d.radius);
    expect(f.sent).toEqual([]);
  });
});
