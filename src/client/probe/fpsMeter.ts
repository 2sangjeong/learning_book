export interface FpsSummary {
  /** 평균 fps = 프레임 수 / 걸린 시간(초) */
  avg: number;
  /** 가장 느렸던 프레임 하나의 순간 fps = 1000 / 최대 간격 */
  min: number;
  /** 순간 fps의 하위 5% 지점 */
  p5: number;
  /** 잰 프레임 간격의 수 */
  frames: number;
  durationMs: number;
}

export interface FpsMeter {
  tick(nowMs: number): void;
  summary(): FpsSummary;
}

const ZERO: FpsSummary = { avg: 0, min: 0, p5: 0, frames: 0, durationMs: 0 };

/** requestAnimationFrame 시각(ms)을 받아 프레임 간격으로 fps를 요약한다. */
export function createFpsMeter(): FpsMeter {
  const intervals: number[] = [];
  let first: number | null = null;
  let last = 0;

  return {
    tick(nowMs: number): void {
      if (first === null) {
        first = nowMs;
        last = nowMs;
        return;
      }
      const dt = nowMs - last;
      if (dt <= 0) return; // 같은 틱이나 거꾸로 간 시각은 표본이 아니다
      intervals.push(dt);
      last = nowMs;
    },
    summary(): FpsSummary {
      if (first === null || intervals.length === 0) return { ...ZERO };
      const durationMs = last - first;
      const sorted = intervals.map((dt) => 1000 / dt).sort((a, b) => a - b);
      const p5 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.05))] as number;
      return {
        avg: (intervals.length * 1000) / durationMs,
        min: 1000 / Math.max(...intervals),
        p5,
        frames: intervals.length,
        durationMs,
      };
    },
  };
}
