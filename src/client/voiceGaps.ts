// 부모 목소리 쉼 설정(T26): 문장 사이·숫자 사이 쉼(ms). 확인용 화면에서 귀로 맞춘다. 값은 localStorage에 둔다.
export const GAPS_KEY = 'voice.gaps.v1';
export const STEP_MS = 50;
export const SENTENCE_GAP_MAX = 1500;
export const WORD_GAP_MAX = 1000;

export interface Gaps {
  sentenceGapMs: number;
  wordGapMs: number;
}

export const DEFAULT_GAPS: Gaps = { sentenceGapMs: 400, wordGapMs: 300 };

const snap = (v: unknown, max: number, fallback: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(0, Math.round(v / STEP_MS) * STEP_MS));
};

/** 범위(0–1500, 0–1000)로 자르고 50 단위로 맞춘다. 숫자가 아니면 기본값. */
export const clampGaps = (g: Partial<Record<keyof Gaps, unknown>>): Gaps => ({
  sentenceGapMs: snap(g.sentenceGapMs, SENTENCE_GAP_MAX, DEFAULT_GAPS.sentenceGapMs),
  wordGapMs: snap(g.wordGapMs, WORD_GAP_MAX, DEFAULT_GAPS.wordGapMs),
});

export interface GapSettings {
  get(): Gaps;
  set(patch: Partial<Gaps>): Gaps;
  /** 바뀔 때마다 부른다. 돌려준 함수를 부르면 구독을 끊는다. */
  subscribe(fn: (g: Gaps) => void): () => void;
}

export function createGapSettings(storage: Pick<Storage, 'getItem' | 'setItem'>): GapSettings {
  const load = (): Gaps => {
    try {
      const raw = storage.getItem(GAPS_KEY);
      if (raw === null) return { ...DEFAULT_GAPS };
      const v: unknown = JSON.parse(raw);
      if (typeof v !== 'object' || v === null || Array.isArray(v)) return { ...DEFAULT_GAPS };
      return clampGaps(v as Record<string, unknown>);
    } catch {
      return { ...DEFAULT_GAPS };
    }
  };
  let current = load();
  const subs = new Set<(g: Gaps) => void>();
  return {
    get: () => ({ ...current }),
    set(patch): Gaps {
      current = clampGaps({ ...current, ...patch });
      try {
        storage.setItem(GAPS_KEY, JSON.stringify(current));
      } catch {
        // 저장소를 쓸 수 없어도 이번 실행에는 반영한다
      }
      for (const fn of [...subs]) fn({ ...current });
      return { ...current };
    },
    subscribe(fn): () => void {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}
