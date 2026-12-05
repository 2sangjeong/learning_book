import { expect, test } from 'vitest';
import { DEFAULT_GAPS, GAPS_KEY, clampGaps, createGapSettings } from '../../src/client/voiceGaps.js';

const mem = (init: Record<string, string> = {}): Storage => {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, v); },
  };
};

test('쉼 설정: 저장된 값이 없거나 깨졌으면 기본값(600/550)', () => {
  expect(DEFAULT_GAPS).toEqual({ sentenceGapMs: 600, wordGapMs: 550 });
  expect(createGapSettings(mem()).get()).toEqual(DEFAULT_GAPS);
  expect(createGapSettings(mem({ [GAPS_KEY]: 'not json' })).get()).toEqual(DEFAULT_GAPS);
  expect(createGapSettings(mem({ [GAPS_KEY]: '[1]' })).get()).toEqual(DEFAULT_GAPS);
});

test('쉼 설정: localStorage 값을 읽고, 범위 밖 값은 잘라내고 50 단위로 맞춘다', () => {
  expect(createGapSettings(mem({ [GAPS_KEY]: JSON.stringify({ sentenceGapMs: 700, wordGapMs: 150 }) })).get()).toEqual({ sentenceGapMs: 700, wordGapMs: 150 });
  expect(clampGaps({ sentenceGapMs: 99999, wordGapMs: -5 })).toEqual({ sentenceGapMs: 1500, wordGapMs: 0 });
  expect(clampGaps({ sentenceGapMs: 2000, wordGapMs: 2000 })).toEqual({ sentenceGapMs: 1500, wordGapMs: 1000 });
  expect(clampGaps({ sentenceGapMs: 530, wordGapMs: Number.NaN })).toEqual({ sentenceGapMs: 550, wordGapMs: 550 });
  expect(createGapSettings(mem({ [GAPS_KEY]: JSON.stringify({ sentenceGapMs: 'x', wordGapMs: 5000 }) })).get()).toEqual({ sentenceGapMs: 600, wordGapMs: 1000 });
});

test('쉼 설정: 바꾸면 저장하고 구독자(지금 speaker)에게 바로 알린다, 저장소가 막혀도 던지지 않는다', () => {
  const st = mem();
  const g = createGapSettings(st);
  const seen: unknown[] = [];
  const off = g.subscribe((v) => seen.push(v));
  g.set({ sentenceGapMs: 800 });
  expect(g.get()).toEqual({ sentenceGapMs: 800, wordGapMs: 550 });
  expect(JSON.parse(st.getItem(GAPS_KEY) as string)).toEqual({ sentenceGapMs: 800, wordGapMs: 550 });
  g.set({ wordGapMs: 5000 });
  expect(g.get().wordGapMs).toBe(1000);
  expect(seen).toEqual([{ sentenceGapMs: 800, wordGapMs: 550 }, { sentenceGapMs: 800, wordGapMs: 1000 }]);
  off();
  g.set({ wordGapMs: 0 });
  expect(seen).toHaveLength(2);
  const broken = { ...mem(), setItem: () => { throw new Error('full'); } } as Storage;
  const b = createGapSettings(broken);
  expect(() => b.set({ sentenceGapMs: 200 })).not.toThrow();
  expect(b.get().sentenceGapMs).toBe(200);
});

test('쉼 설정: 저장된 값이 있으면 새 기본값보다 우선(덮어쓰지 않는다), 없으면 600/550', () => {
  const st = mem({ [GAPS_KEY]: JSON.stringify({ sentenceGapMs: 400, wordGapMs: 300 }) });
  expect(createGapSettings(st).get()).toEqual({ sentenceGapMs: 400, wordGapMs: 300 });
  expect(JSON.parse(st.getItem(GAPS_KEY) as string)).toEqual({ sentenceGapMs: 400, wordGapMs: 300 }); // 읽기만 하고 쓰지 않음
  expect(createGapSettings(mem()).get()).toEqual({ sentenceGapMs: 600, wordGapMs: 550 });
});
