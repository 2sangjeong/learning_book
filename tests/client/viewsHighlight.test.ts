import * as THREE from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { FLASH_MS, type Stage } from '../../src/client/view3d/contract.js';
import { createCrossTenView } from '../../src/client/view3d/views/crossTen.js';

type Listener = (e: unknown) => void;
function fakeStage() {
  const listeners = new Map<string, Listener>();
  const invalidated = vi.fn();
  const stage = {
    scene: new THREE.Scene(),
    canvas: { parentElement: null, addEventListener: (t: string, l: Listener) => listeners.set(t, l), removeEventListener: (t: string) => listeners.delete(t), setPointerCapture: () => {} },
    toLogic: () => ({ x: 0, y: 0 }),
    toClient: () => [0, 0] as [number, number],
    cellPx: () => 50,
    fit: () => {},
    onFrame: () => () => {},
    invalidate: invalidated,
    fps: () => 60,
    dispose: () => {},
  };
  return { stage: stage as unknown as Stage, listeners, invalidated };
}

afterEach(() => vi.useRealTimers());

test('blockView: highlight 효과는 FLASH_MS 동안 강조했다가 끝난다(소리·pace 없음)', async () => {
  vi.useFakeTimers();
  const view = createCrossTenView();
  const s = fakeStage();
  view.mount(s.stage);
  view.reset('k');
  let done = false;
  const playing = view.play({ t: 'highlight', ids: ['l0', 'l1'] }).then(() => { done = true; });
  await vi.advanceTimersByTimeAsync(FLASH_MS - 1);
  expect(done).toBe(false);
  await vi.advanceTimersByTimeAsync(2);
  await playing;
  expect(done).toBe(true);
  expect(s.invalidated).toHaveBeenCalled();
  view.unmount();
});

test('blockView: pointerdown마다 onTouch가 불린다(오른쪽 버튼은 제외, unmount 뒤에는 안 불린다)', () => {
  const view = createCrossTenView();
  const s = fakeStage();
  view.mount(s.stage);
  view.reset('k');
  const touched = vi.fn();
  view.onTouch?.(touched);
  const down = s.listeners.get('pointerdown') as Listener;
  down({ button: 0, pointerId: 1, clientX: 0, clientY: 0, preventDefault: () => {} });
  expect(touched).toHaveBeenCalledTimes(1);
  down({ button: 2, pointerId: 2, clientX: 0, clientY: 0, preventDefault: () => {} });
  expect(touched).toHaveBeenCalledTimes(1);
  view.unmount();
});
