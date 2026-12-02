import type { SlotView, Vec2 } from './contract.js';

/** 거리 ≤ radius인 빈 칸 중 가장 가까운 칸의 id. 없으면 null. 같은 거리면 앞 칸. */
export function snapTarget(
  at: Vec2,
  slots: SlotView[],
  occupied: ReadonlySet<string>,
  radius = 1.0,
): string | null {
  let best: string | null = null;
  let bestDist = Infinity;
  for (const s of slots) {
    if (occupied.has(s.id)) continue;
    const d = Math.hypot(at.x - s.center.x, at.y - s.center.y);
    if (d <= radius && d < bestDist) {
      best = s.id;
      bestDist = d;
    }
  }
  return best;
}
