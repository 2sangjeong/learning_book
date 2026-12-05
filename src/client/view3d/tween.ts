import type { Vec2 } from '../../logic/activities/contract.js';

/** 시간 기반 보간(ease-out cubic). 프레임 수가 아니라 경과 시간만으로 위치가 정해진다. */
export function tween(from: Vec2, to: Vec2, durationMs: number): (elapsedMs: number) => Vec2 {
  return (elapsedMs) => {
    const t = durationMs <= 0 ? 1 : Math.min(1, Math.max(0, elapsedMs / durationMs));
    const e = 1 - (1 - t) ** 3;
    return t >= 1 ? { x: to.x, y: to.y } : { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
  };
}
