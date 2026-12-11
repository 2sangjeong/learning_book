import { afterEach, describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadContentFile } from '../../src/content/loader.js';
import { REQUIRED_LINES } from '../../src/content/schema.js';
import type { ContentDoc } from '../../src/content/types.js';
import { activities } from '../../src/logic/activities/index.js';
import { buildProblem, enumerateSpace } from '../../src/logic/generators/index.js';
import { renderLine } from '../../src/logic/lines.js';
import { createRng } from '../../src/logic/rng.js';
import type { Problem } from '../../src/logic/problem.js';
import { buildManifest, COUNT_WORDS, GROUP_WORDS, MAX_COUNT, speechKey } from '../../src/logic/voice.js';
import { b4Inline } from '../fixtures/steps.js';

const content: ContentDoc = loadContentFile(resolve(import.meta.dirname, '../../content/math.json'));
const steps = content.books.flatMap((b) => b.steps);
const manifest = buildManifest(content);
const byKey = new Map(manifest.entries.map((e) => [e.key, e]));

const problemsOf = (step: (typeof steps)[number]): Problem[] => {
  const rng = createRng(1);
  return enumerateSpace(step.activity, step.generator).map((seed) => buildProblem(step, seed, rng));
};

describe('speechKey', () => {
  test('앞뒤 공백을 지우고 연속 공백을 한 칸으로 만든다', () => {
    expect(speechKey('  모두  몇 개일까? ')).toBe('모두 몇 개일까?');
    expect(speechKey('a\t b\n c')).toBe('a b c');
    expect(speechKey('   ')).toBe('');
  });
});

describe('COUNT_WORDS', () => {
  test('MAX_COUNT는 매트 용량(막대 3×10 + 낱개 19 = 49)이고, 49개 하나부터 마흔아홉까지 고유어', () => {
    expect(MAX_COUNT).toBe(49);
    expect(COUNT_WORDS).toHaveLength(MAX_COUNT);
    expect(COUNT_WORDS[0]).toBe('하나');
    expect(COUNT_WORDS[9]).toBe('열');
    expect(COUNT_WORDS[10]).toBe('열하나');
    expect(COUNT_WORDS[29]).toBe('서른');
    expect(COUNT_WORDS[30]).toBe('서른하나');
    expect(COUNT_WORDS[48]).toBe('마흔아홉');
    expect(new Set(COUNT_WORDS).size).toBe(49);
  });
});

describe('buildManifest(content/math.json)', () => {
  test('내용 버전을 싣고, 키는 유일하며 오름차순이고 빈 키가 없다', () => {
    expect(manifest.contentVersion).toBe(content.version);
    const keys = manifest.entries.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual([...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    expect(keys.every((k) => k !== '' && k === speechKey(k))).toBe(true);
    expect(manifest.entries.every((e) => e.steps.length > 0)).toBe(true);
  });

  test('"모두 몇 개일까?"는 sentence, COUNT_WORDS 49개는 모두 word', () => {
    expect(byKey.get('모두 몇 개일까?')?.kind).toBe('sentence');
    for (const w of COUNT_WORDS) {
      expect(byKey.get(w)?.kind).toBe('word');
      expect(byKey.get(w)?.steps).toEqual(steps.map((s) => s.id).sort());
    }
    expect(manifest.entries.filter((e) => e.kind === 'word')).toHaveLength(MAX_COUNT + GROUP_WORDS.length); // 세는 말 49 + 묶음 낱말 5(같은 수씩 묶기)
    expect(manifest.entries.filter((e) => e.kind === 'sentence').length).toBeGreaterThan(100);
  });

  test('2권 2단계 8+5의 식 "팔 더하기 오는 십삼, 십 더하기 삼"과 소개 "여덟개랑 다섯개를 합쳐 볼까?"가 있다', () => {
    expect(byKey.get('팔 더하기 오는 십삼, 십 더하기 삼')?.steps).toEqual(['math.b2.s2']);
    expect(byKey.get('여덟개랑 다섯개를 합쳐 볼까?')?.steps).toContain('math.b2.s2');
  });

  test('핵심 단계(parentConfirm)만 explain 줄을 싣는다', () => {
    const explainStep = steps.find((s) => s.mastery.parentConfirm && s.activity === 'bundle-ten');
    if (explainStep === undefined) throw new Error('핵심 단계를 찾지 못함');
    const p = problemsOf(explainStep)[0] as Problem;
    const [v] = (activities['bundle-ten']?.lineVars(p, { explain: true }) ?? []).filter((e) => e.line === 'explain');
    if (v === undefined) throw new Error('explain 줄이 없다');
    const key = speechKey(renderLine(explainStep.lines['explain'] ?? [], v.vars).speech);
    expect(byKey.get(key)?.steps).toEqual([explainStep.id]);
  });

  test('줄이 없는 단계(내용 오류)는 삼키지 않고 던진다', () => {
    const broken: ContentDoc = {
      ...content,
      books: content.books.map((b) => ({
        ...b,
        steps: b.steps.map((s) => (s.id === 'math.b2.s2' ? { ...s, lines: { ...s.lines, help: undefined as never } } : s)),
      })),
    };
    expect(() => buildManifest(broken)).toThrow(/help/);
  });

  test('등록되지 않은 활동은 던진다', () => {
    const odd = { ...content, books: [{ ...(content.books[0] as ContentDoc['books'][number]), steps: [{ ...(steps[0] as (typeof steps)[number]), activity: 'nope' as never }] }] };
    expect(() => buildManifest(odd)).toThrow(/nope/);
  });

  test('빈 문장은 목록에 넣지 않는다', () => {
    const blank: ContentDoc = {
      ...content,
      books: content.books.map((b) => ({
        ...b,
        steps: b.steps.map((s) => (s.id === 'math.b2.s2' ? { ...s, lines: { ...s.lines, help: [{ text: ' ', voice: null }] } } : s)),
      })),
    };
    expect(buildManifest(blank).entries.some((e) => e.key === '')).toBe(false);
  });
});

describe('lineVars', () => {
  test('모든 단계에서 그 활동이 쓰는 lines 키가 공간 전체에서 한 번 이상 나온다(REQUIRED_LINES 기준)', () => {
    for (const step of steps) {
      const def = activities[step.activity];
      if (def === undefined) throw new Error(step.activity);
      const seen = new Set<string>();
      for (const p of problemsOf(step)) {
        for (const explain of step.mastery.parentConfirm ? [false, true] : [false]) for (const e of def.lineVars(p, { explain })) seen.add(e.line); // explain은 부모 확인 단계만(buildManifest와 같다)
      }
      const missing = REQUIRED_LINES[step.activity].filter((k) => !seen.has(k));
      expect({ step: step.id, missing }).toEqual({ step: step.id, missing: [] });
      // 그 활동이 내는 줄은 모두 단계 내용에 정의돼 있다.
      expect([...seen].filter((k) => step.lines[k] === undefined)).toEqual([]);
    }
  });

  test('countTick 줄은 k = 1..n이 모두 나온다(count n=7이면 k 7개)', () => {
    const def = activities['count-objects'];
    const ticks = def?.lineVars({ kind: 'count', n: 7, choices: [6, 7, 8] }, { explain: false }).filter((e) => e.line === 'countTick');
    expect(ticks?.map((e) => e.vars)).toEqual([1, 2, 3, 4, 5, 6, 7].map((k) => ({ k, n: 7 })));
  });

  test('combine의 countTick은 a에서 이어 센 k = a+1..a+b', () => {
    const ticks = activities['combine']
      ?.lineVars({ kind: 'add', a: 12, b: 3, sum: 15, choices: [14, 15, 16] }, { explain: true })
      .filter((e) => e.line === 'countTick');
    expect(ticks?.map((e) => e.vars['k'])).toEqual([13, 14, 15]);
  });

  test('explain이면 묻기·판정 줄이 빠지고(explain 활동은 explain 줄), 아니면 intro가 나온다', () => {
    const p: Problem = { kind: 'bundle', n: 23, tens: 2, ones: 3, tensChoices: [1, 2, 3], onesChoices: [2, 3, 4] };
    const lines = (explain: boolean) => activities['bundle-ten']?.lineVars(p, { explain }).map((e) => e.line);
    expect(lines(false)).toEqual(['intro', 'askParts', 'equation', 'help']);
    expect(lines(true)).toEqual(['explain']);
  });

  test('잘못된 문제 종류는 던진다', () => {
    const wrong: Problem = { kind: 'build', n: 12 };
    for (const [type, def] of Object.entries(activities)) {
      if (type === 'place-value-build') continue;
      expect(() => def?.lineVars(wrong, { explain: false })).toThrow();
    }
  });
});

describe('1·2권 manifest 스냅숏(G8)', () => {
  test('1·2권 단계의 manifest 키 집합이 tests/fixtures/manifest-b12.txt와 같다', () => {
    const expected = readFileSync(resolve(import.meta.dirname, '../fixtures/manifest-b12.txt'), 'utf8').split('\n').filter((k) => k !== '');
    const actual = manifest.entries.filter((e) => e.steps.some((s) => /^math\.b[12]\./.test(s))).map((e) => e.key);
    expect(new Set(actual).size).toBe(actual.length);
    expect([...actual].sort()).toEqual([...expected].sort());
  });
});

describe('1–3권 manifest 스냅숏(G8, 4권 코드가 들어간 뒤에도 같다)', () => {
  test('1–3권 단계의 manifest 키 집합이 tests/fixtures/manifest-b123.txt와 같다', () => {
    const expected = readFileSync(resolve(import.meta.dirname, '../fixtures/manifest-b123.txt'), 'utf8').split('\n').filter((k) => k !== '');
    const actual = manifest.entries.filter((e) => e.steps.some((s) => /^math\.b[123]\./.test(s))).map((e) => e.key);
    expect(new Set(actual).size).toBe(actual.length);
    expect(expected).toHaveLength(995); // 운영 중인 목소리 팩 v6의 클립 수
    expect([...actual].sort()).toEqual([...expected].sort());
  });
});

describe('GROUP_WORDS(묶음 낱말)', () => {
  const registry = activities as Record<string, unknown>;
  const saved = new Map<string, unknown>();
  afterEach(() => {
    for (const [k, def] of saved) {
      if (def === undefined) delete registry[k];
      else registry[k] = def;
    }
    saved.clear();
  });
  const stub = (type: string) => ({
    type,
    supportsTap: false,
    init: () => { throw new Error('stub'); },
    reduce: (s: unknown) => s,
    pieces: () => [],
    slots: () => [],
    lineVars: () => [],
  });
  const withB4 = (steps: Array<(typeof b4Inline)[keyof typeof b4Inline]>): ContentDoc => ({
    ...content,
    books: [...content.books.filter((b) => b.id !== 'math.b4'), { id: 'math.b4', title: '곱하기 산', icon: 'x', available: false, steps }],
  });

  test('GROUP_WORDS는 다섯 개다', () => {
    expect(GROUP_WORDS).toEqual(['한 묶음', '두 묶음', '세 묶음', '네 묶음', '다섯 묶음']);
  });

  test('GROUP_WORDS 5개가 make-groups·build-groups 단계에서만 manifest의 word로 들어가고, 1–3권 단계에는 붙지 않는다', () => {
    for (const t of ['make-groups', 'skip-count', 'build-groups', 'times-of']) {
      saved.set(t, registry[t]);
      registry[t] = stub(t);
    }
    const m = buildManifest(withB4(Object.values(b4Inline)));
    const byK = new Map(m.entries.map((e) => [e.key, e]));
    for (const w of GROUP_WORDS) {
      const e = byK.get(w);
      expect(e?.kind).toBe('word');
      expect(e?.steps).toEqual(['math.b4.s1', 'math.b4.s3']);
    }
    // 세는 말은 이전처럼 모든 단계에 있다(4권 포함)
    expect(byK.get('하나')?.steps).toEqual(expect.arrayContaining(['math.b3.s1', 'math.b4.s1', 'math.b4.s2', 'math.b4.s4']));
    // 1–3권 manifest 키는 4권을 넣어도 변하지 않는다
    const b123 = m.entries.filter((e) => e.steps.some((s) => /^math\.b[123]\./.test(s))).map((e) => e.key);
    expect(b123.some((k) => GROUP_WORDS.includes(k))).toBe(false);
    expect(b123.sort()).toEqual(manifest.entries.filter((e) => e.steps.some((s) => /^math\.b[123]\./.test(s))).map((e) => e.key).sort());
  });

  test('현재 내용의 manifest에는 GROUP_WORDS가 같은 수씩 묶기(math.b4.s1)·몇씩 몇 묶음(math.b4.s3)·그림을 식으로 ×(math.b4.s5, M8.1)에만 있다', () => {
    for (const w of GROUP_WORDS) {
      expect(byKey.get(w)?.kind).toBe('word');
      expect(byKey.get(w)?.steps).toEqual(['math.b4.s1', 'math.b4.s3', 'math.b4.s5']);
    }
  });
});
