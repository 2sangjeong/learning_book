import * as THREE from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import type { Effect } from '../../src/logic/activities/contract.js';
import { HIGHLIGHT_MS, type ActivityView, type Stage } from '../../src/client/view3d/contract.js';
import { createTenFrameAddView } from '../../src/client/view3d/views/tenFrameAdd.js';
import { createPictureView } from '../../src/client/view3d/views/pictureView.js';
import { createPlaceValueBuildView } from '../../src/client/view3d/views/placeValueBuild.js';

function fakeStage(): Stage {
  const stub = {
    scene: new THREE.Scene(),
    canvas: { parentElement: null, addEventListener: () => {}, removeEventListener: () => {} },
    toLogic: () => ({ x: 0, y: 0 }),
    toClient: () => [0, 0] as [number, number],
    cellPx: () => 50,
    fit: () => {},
    onFrame: () => () => {},
    invalidate: () => {},
    fps: () => 60,
    dispose: () => {},
  };
  return stub as unknown as Stage;
}

afterEach(() => vi.useRealTimers());

const count: Effect = { t: 'countTogether', spoken: ['하나', '둘', '셋'], highlight: ['a', 'b', 'c'] };

const makers: Array<[string, () => ActivityView]> = [
  ['blockView(ten-frame-add)', () => createTenFrameAddView()],
  ['pictureView', () => createPictureView()],
  ['placeValueBuild(블록)', () => createPlaceValueBuildView()],
];

for (const [name, make] of makers) {
  test(`${name}: play(countTogether, pace)는 강조 i 뒤 pace(i)를 차례로 기다린다(앞 박자가 끝나야 다음)`, async () => {
    const view = make();
    view.mount(fakeStage());
    const calls: number[] = [];
    const release: Array<() => void> = [];
    const pace = (i: number): Promise<void> => {
      calls.push(i);
      return new Promise<void>((r) => release.push(r));
    };
    let done = false;
    const playing = view.play(count, pace).then(() => { done = true; });
    await vi.waitFor(() => expect(calls).toEqual([0]));
    release.shift()!();
    await vi.waitFor(() => expect(calls).toEqual([0, 1]));
    expect(done).toBe(false);
    release.shift()!();
    await vi.waitFor(() => expect(calls).toEqual([0, 1, 2]));
    release.shift()!();
    await playing;
    expect(done).toBe(true);
    view.unmount();
  });

  test(`${name}: pace가 없으면 지금처럼 강조마다 HIGHLIGHT_MS를 기다린다`, async () => {
    vi.useFakeTimers();
    const view = make();
    view.mount(fakeStage());
    let done = false;
    const playing = view.play({ t: 'countTogether', spoken: ['하나'], highlight: ['a'] }).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(HIGHLIGHT_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    await playing;
    expect(done).toBe(true);
    view.unmount();
  });
}
