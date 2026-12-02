import { expect, test } from 'vitest';
import { createRenderLoop } from '../../src/client/view3d/renderLoop.js';

function harness(opts: { busy?: () => boolean; continuous?: () => boolean } = {}) {
  let queue: Array<{ id: number; cb: (now: number) => void }> = [];
  let nextId = 1;
  const dts: number[] = [];
  let renders = 0;
  const loop = createRenderLoop({
    raf: (cb) => {
      const id = nextId++;
      queue.push({ id, cb });
      return id;
    },
    caf: (id) => {
      queue = queue.filter((q) => q.id !== id);
    },
    frame: (dt) => {
      dts.push(dt);
      return opts.busy?.() ?? false;
    },
    render: () => {
      renders += 1;
    },
    ...(opts.continuous === undefined ? {} : { continuous: opts.continuous }),
  });
  /** 예약된 프레임 하나를 now 시각으로 실행한다. 예약이 없으면 false. */
  const run = (now: number): boolean => {
    const q = queue.shift();
    if (q === undefined) return false;
    q.cb(now);
    return true;
  };
  return { loop, run, dts, renders: () => renders, pending: () => queue.length };
}

test('renderLoop: 시작하면 한 번 그리고, 바뀐 것이 없으면 잠든다(예약된 프레임 없음)', () => {
  const h = harness();
  expect(h.pending()).toBe(1);
  expect(h.run(16)).toBe(true);
  expect(h.renders()).toBe(1);
  expect(h.pending()).toBe(0);
  expect(h.run(32)).toBe(false);
  expect(h.renders()).toBe(1);
});

test('renderLoop: invalidate는 잠든 루프를 깨워 한 번 더 그리고, 여러 번 불러도 프레임은 하나만 예약한다', () => {
  const h = harness();
  h.run(16);
  h.loop.invalidate();
  h.loop.invalidate();
  h.loop.invalidate();
  expect(h.pending()).toBe(1);
  h.run(500);
  expect(h.renders()).toBe(2);
  expect(h.pending()).toBe(0);
  expect(h.loop.renders()).toBe(2);
});

test('renderLoop: frame 콜백이 true(움직이는 중)를 돌려주는 동안은 매 프레임 그리고, false가 되면 잠든다', () => {
  let busy = true;
  const h = harness({ busy: () => busy });
  h.run(16);
  h.run(32);
  h.run(48);
  expect(h.renders()).toBe(3);
  expect(h.pending()).toBe(1);
  busy = false;
  h.run(64);
  expect(h.renders()).toBe(4); // 마지막 움직임까지 그린 뒤
  expect(h.pending()).toBe(0); // 잠든다
});

test('renderLoop: continuous가 true인 동안은 바뀐 것이 없어도 계속 그린다(확인용 화면·50블록 장면)', () => {
  let on = true;
  const h = harness({ continuous: () => on });
  for (let i = 1; i <= 5; i++) h.run(i * 16);
  expect(h.renders()).toBe(5);
  on = false;
  h.run(96);
  expect(h.pending()).toBe(0);
});

test('renderLoop: 깨어난 첫 프레임의 dt는 0이고(잠든 시간이 튀지 않게), 이어지는 프레임은 100ms로 자른다', () => {
  const h = harness();
  h.run(16);
  expect(h.dts).toEqual([0]);
  h.loop.invalidate();
  h.run(10_000); // 오래 잠들었다 깨어남
  expect(h.dts).toEqual([0, 0]);
  let busy = true;
  const k = harness({ busy: () => busy });
  k.run(16);
  k.run(32);
  k.run(5_000); // 탭이 멈췄다 돌아옴
  expect(k.dts).toEqual([0, 16, 100]);
  busy = false;
});

test('renderLoop: 프레임 콜백 안에서 invalidate하면 한 프레임 더 그린다', () => {
  let again = true;
  let loopRef: { invalidate(): void } | null = null;
  let queue: Array<(n: number) => void> = [];
  let renders = 0;
  const loop = createRenderLoop({
    raf: (cb) => (queue.push(cb), queue.length),
    caf: () => {},
    frame: () => {
      if (again) {
        again = false;
        loopRef?.invalidate();
      }
      return false;
    },
    render: () => {
      renders += 1;
    },
  });
  loopRef = loop;
  queue.shift()?.(16);
  expect(queue).toHaveLength(1);
  queue.shift()?.(32);
  expect(renders).toBe(2);
  expect(queue).toHaveLength(0);
});

test('renderLoop: dispose 뒤에는 그리지도 예약하지도 않는다', () => {
  const h = harness();
  h.loop.dispose();
  expect(h.pending()).toBe(0);
  h.loop.invalidate();
  expect(h.pending()).toBe(0);
  expect(h.renders()).toBe(0);
});
