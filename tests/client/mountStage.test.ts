import { expect, test, vi } from 'vitest';
import { mountStage } from '../../src/client/view3d/mountStage.js';
import type { ActivityView, Stage } from '../../src/client/view3d/contract.js';

const canvas = {} as HTMLCanvasElement;
const fakeView = (mount: ActivityView['mount']): ActivityView => ({
  mount,
  render: () => {},
  reset: () => {},
  play: async () => {},
  onIntent: () => {},
  unmount: vi.fn(),
});

test('mountStage: 성공하면 만든 무대를 돌려주고 view에 붙인다', () => {
  const stage = { dispose: vi.fn() } as unknown as Stage;
  const mount = vi.fn();
  const view = fakeView(mount);
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(mountStage(canvas, view, () => stage)).toBe(stage);
  expect(mount).toHaveBeenCalledWith(stage);
  expect(stage.dispose).not.toHaveBeenCalled();
  expect(err).not.toHaveBeenCalled();
  err.mockRestore();
});

test('mountStage: view.mount가 던지면 오류를 console.error로 남기고 이미 만든 무대를 정리하고 null을 돌려준다', () => {
  const stage = { dispose: vi.fn() } as unknown as Stage;
  const boom = new Error('mount 실패');
  const view = fakeView(() => {
    throw boom;
  });
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(mountStage(canvas, view, () => stage)).toBeNull();
  expect(stage.dispose).toHaveBeenCalledTimes(1);
  expect(view.unmount).toHaveBeenCalledTimes(1);
  expect(err).toHaveBeenCalledWith(boom);
  err.mockRestore();
});

test('mountStage: 무대를 만들지 못해도(WebGL 없음) null이고 오류가 남는다. 정리가 또 던져도 삼킨다', () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  const view = fakeView(() => {});
  expect(
    mountStage(canvas, view, () => {
      throw new Error('no webgl');
    }),
  ).toBeNull();
  expect(err).toHaveBeenCalledTimes(1);
  expect(view.unmount).not.toHaveBeenCalled(); // 붙은 적이 없다

  const bad = { dispose: () => { throw new Error('dispose 실패'); } } as unknown as Stage;
  const v2 = fakeView(() => { throw new Error('mount 실패'); });
  expect(mountStage(canvas, v2, () => bad)).toBeNull();
  err.mockRestore();
});
