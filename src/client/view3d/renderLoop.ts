// 필요할 때만 그리는 프레임 루프(L10). 움직이는 것이 있거나 바뀐 것이 있을 때만 그리고, 아니면 잠든다.
export interface RenderLoopDeps {
  raf(cb: (nowMs: number) => void): number;
  caf(id: number): void;
  /** 매 프레임 그리기 전에 불린다. 아직 움직이는 중이면 true. */
  frame(dtMs: number): boolean;
  render(nowMs: number): void;
  /** true인 동안은 바뀐 것이 없어도 계속 그린다(확인용 화면, 50블록 장면). */
  continuous?(): boolean;
}

export interface RenderLoop {
  /** 그릴 것이 바뀌었다고 알린다. 잠들어 있으면 깨운다. */
  invalidate(): void;
  /** 지금까지 그린 횟수 */
  renders(): number;
  dispose(): void;
}

const MAX_DT_MS = 100; // 탭이 멈췄다 돌아와도 한 번에 튀지 않게

export function createRenderLoop(deps: RenderLoopDeps): RenderLoop {
  let id: number | null = null;
  let dirty = true;
  let last = 0; // 0이면 잠들어 있다가 깨어난 첫 프레임
  let drawn = 0;
  let disposed = false;

  const schedule = (): void => {
    if (id === null && !disposed) id = deps.raf(tick);
  };

  function tick(now: number): void {
    id = null;
    if (disposed) return;
    const dt = last === 0 ? 0 : Math.min(MAX_DT_MS, now - last);
    last = now;
    dirty = false;
    const busy = deps.frame(dt);
    deps.render(now);
    drawn += 1;
    if (busy || dirty || (deps.continuous?.() ?? false)) schedule();
    else last = 0; // 잠든다: 다음에 깨어날 때 잠든 시간이 dt로 잡히지 않게
  }

  schedule();
  return {
    invalidate(): void {
      dirty = true;
      schedule();
    },
    renders: () => drawn,
    dispose(): void {
      disposed = true;
      if (id !== null) deps.caf(id);
      id = null;
    },
  };
}
