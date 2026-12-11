import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { ContentError } from '../../src/content/errors.js';
import { loadContentFile, validateContent } from '../../src/content/loader.js';
import { renderLine, type LineFragment } from '../../src/logic/lines.js';
import { makeQuickContent } from '../../scripts/make-quick-content.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(join(root, 'tests/content/fixtures', `bad-${name}.json`), 'utf8'));
const real = (): any => JSON.parse(readFileSync(join(root, 'content/math.json'), 'utf8'));
const step = (doc: any, id: string): any => doc.books.flatMap((b: any) => b.steps).find((s: any) => s.id === id);

/** 오류를 잡아 돌려준다(던지지 않으면 테스트 실패). */
function rejected(json: unknown): ContentError {
  try {
    validateContent(json);
  } catch (e) {
    expect(e).toBeInstanceOf(ContentError);
    return e as ContentError;
  }
  throw new Error('거부되지 않았다');
}

const BAD_FIXTURES: Array<[string, string]> = [
  ['no-books', 'books'],
  ['no-activity', 'books[0].steps[0].activity'],
  ['unknown-activity', 'books[0].steps[0].activity'],
  ['range', 'books[0].steps[0].generator.a[1]'],
  ['range-order', 'books[0].steps[0].generator.a'],
  ['cross-both', 'books[0].steps[0].generator'],
  ['empty-space', 'books[0].steps[0].generator'],
  ['choices-count', 'books[0].steps[0].generator.choices'],
  ['dup-id', 'books[0].steps[1].id'],
  ['id-prefix', 'books[0].steps[0].id'],
  ['placeholder', 'books[0].steps[0].lines.intro[0].text'],
  ['lines-missing', 'books[0].steps[0].lines.ask'],
  ['clean-solves', 'books[0].steps[0].mastery.requiredCleanSolves'],
  ['norepeat', 'books[0].steps[0].generator.noRepeatLast'],
  ['count-range', 'books[0].steps[0].generator'], // 활동이 시작하지 못하는 개수(11..15)
  ['cross-ten-sum', 'books[0].steps[0].generator'], // mustCrossTen 없이 합 13..30: 활동 조건 밖 문제
];

describe('잘못된 내용 16종', () => {
  test('픽스처가 16종이다', () => expect(BAD_FIXTURES).toHaveLength(16));
  test.each(BAD_FIXTURES)('%s 거부, path=%s', (name, path) => {
    expect(rejected(fixture(name)).path).toBe(path);
  });
});

describe('생성기 모양 검사', () => {
  test('activity와 다른 모양의 generator는 ContentError(TypeError 아님)', () => {
    const d = real();
    step(d, 'math.b2.s1').generator = step(d, 'math.b1.s1').generator;
    expect(rejected(d).path).toMatch(/^books\[1\]\.steps\[0\]\.generator/);
  });
  test('activity가 요구하는 generator 필드가 없으면 그 필드 경로', () => {
    const d = real();
    delete step(d, 'math.b2.s2').generator.b;
    expect(rejected(d).path).toBe('books[1].steps[1].generator.b');
  });
  test('모르는 generator 필드(오타)는 거부', () => {
    const d = real();
    step(d, 'math.b2.s2').generator.mustCrosTen = true;
    expect(rejected(d).path).toBe('books[1].steps[1].generator.mustCrosTen');
  });
  test('compare가 있으면 compareRate가 필요하다', () => {
    const d = real();
    delete step(d, 'math.b1.s1').generator.compareRate;
    expect(rejected(d).path).toBe('books[0].steps[0].generator.compareRate');
  });
  test('compareRate만 있고 compare가 없어도 거부', () => {
    const d = real();
    delete step(d, 'math.b1.s1').generator.compare;
    expect(rejected(d).path).toBe('books[0].steps[0].generator.compare');
  });
  test('place-value-build는 pictureRate가 필요하다', () => {
    const d = real();
    delete step(d, 'math.b1.s4').generator.pictureRate;
    expect(rejected(d).path).toBe('books[0].steps[3].generator.pictureRate');
  });
  test('cross-ten은 placeChoices가 필요하다', () => {
    const d = real();
    delete step(d, 'math.b2.s3').generator.placeChoices;
    expect(rejected(d).path).toBe('books[1].steps[2].generator.placeChoices');
  });
  test('placeChoices의 막대 줄이 [0,3] 안에서 선택지를 못 만들면 거부', () => {
    const d = real();
    step(d, 'math.b1.s3').generator.placeChoices.tens.count = 5;
    const e = rejected(d);
    expect(e.path).toBe('books[0].steps[2].generator.placeChoices');
  });
  test('to-equation의 식 선택지를 못 만들면 eqChoices 경로', () => {
    const d = real();
    step(d, 'math.b2.s4').generator.eqChoices.count = 6;
    expect(rejected(d).path).toBe('books[1].steps[3].generator.eqChoices');
  });
});

describe('lines 검사', () => {
  test('숫자 조각에 read가 없으면 거부', () => {
    const d = real();
    delete step(d, 'math.b2.s2').lines.intro[0].read;
    expect(rejected(d).path).toBe('books[1].steps[1].lines.intro[0].read');
  });
  test('{}가 섞인 깨진 자리표시자는 거부', () => {
    const d = real();
    step(d, 'math.b2.s2').lines.ask = [{ text: '{a 개', voice: null }];
    expect(rejected(d).path).toBe('books[1].steps[1].lines.ask[0].text');
  });
  test('맨 앞의 조사 쌍(앞 숫자 없음)은 렌더 시험에서 거부', () => {
    const d = real();
    step(d, 'math.b2.s2').lines.ask = [{ text: ' = ', say: '은/는 ', voice: null }];
    expect(rejected(d).path).toBe('books[1].steps[1].lines.ask');
  });
  test('omitIfZero가 그 활동의 변수가 아니면 거부, 변수면 통과', () => {
    const d = real();
    step(d, 'math.b1.s3').lines.equation[5].omitIfZero = 'sum';
    expect(rejected(d).path).toBe('books[0].steps[2].lines.equation[5].omitIfZero');
    expect(() => validateContent(real())).not.toThrow();
  });
  test('omitIfZero가 문자열이 아니면 스키마 위반', () => {
    const d = real();
    step(d, 'math.b1.s3').lines.equation[5].omitIfZero = 3;
    expect(rejected(d).reason).toMatch(/스키마 위반/);
  });
  test('0일 때 줄어든 문장이 읽을 수 없으면(맨 앞 조사 쌍) 거부', () => {
    const d = real();
    step(d, 'math.b1.s3').lines.equation = [
      { text: '{ones}', read: 'sino', voice: null, omitIfZero: 'ones' },
      { text: ' = ', say: '은/는 ', voice: null },
    ];
    expect(rejected(d).path).toBe('books[0].steps[2].lines.equation');
  });
  test('실제 내용: 0이 될 수 있는 줄(bundle-ten ones, cross-ten ones)은 0을 읽지도 보이지도 않는다', () => {
    const doc = validateContent(real());
    const eq = (id: string) => doc.books.flatMap((b) => b.steps).find((s) => s.id === id)!.lines.equation as LineFragment[];
    const b = renderLine(eq('math.b1.s3'), { n: 20, tens: 2, ones: 0 });
    expect(b.display).toBe('20 = 막대 2개');
    expect(b.speech).toBe('이십은 막대 두개');
    const c = renderLine(eq('math.b2.s3'), { a: 25, b: 5, sum: 30, tens: 3, ones: 0 });
    expect(c.display).toBe('25 + 5 = 30');
    expect(c.speech).toBe('이십오 더하기 오는 삼십');
    expect(renderLine(eq('math.b2.s3'), { a: 8, b: 5, sum: 13, tens: 1, ones: 3 }).display).toBe('8 + 5 = 13 (10 + 3)');
  });
  test('모든 단계에 help 줄이 있다', () => {
    const d = real();
    delete step(d, 'math.b1.s2').lines.help;
    expect(rejected(d).path).toBe('books[0].steps[1].lines.help');
  });
});

describe('파일 읽기', () => {
  test('없는 파일은 ContentError', () => {
    expect(() => loadContentFile('/no/such/content.json')).toThrow(ContentError);
  });
  test('JSON이 아니면 ContentError', () => {
    expect(() => loadContentFile(join(root, 'package.json').replace('package.json', 'tests/setup.ts'))).toThrow(ContentError);
  });
});

describe('content/math.json', () => {
  test('통과, 4권(네 권 모두 available:true, 1~3권은 단계 4개씩, 4권은 단계 5개)', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    expect(c.books).toHaveLength(4);
    expect(c.books.flatMap((b) => b.steps)).toHaveLength(17);
    expect(c.books.map((b) => [b.id, b.available, b.steps.length])).toEqual([
      ['math.b1', true, 4],
      ['math.b2', true, 4],
      ['math.b3', true, 4],
      ['math.b4', true, 5],
    ]);
    expect(c.books[3]?.steps.map((s) => [s.id, s.activity])).toEqual([
      ['math.b4.s1', 'make-groups'],
      ['math.b4.s2', 'skip-count'],
      ['math.b4.s3', 'build-groups'],
      ['math.b4.s4', 'times-of'],
      ['math.b4.s5', 'to-equation'],
    ]);
  });
  test('4권 문장의 "{m}묶음"·"{m}배"는 화면에서 붙여 쓰고(교과서 표기) 읽는 말은 띄어 읽는다(검토 결정 M8-6): 조각은 text "묶음"/say " 묶음", text "배"/say " 배"', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    const frags = (c.books[3]?.steps ?? []).flatMap((s) => Object.values(s.lines).flat());
    const unit = frags.filter((f) => /묶음|배/.test(f.text) && !/몇 (묶음|배)/.test(f.text));
    expect(unit.length).toBeGreaterThanOrEqual(8); // s1 1, s2 1, s3 1, s4 3, s5 2(readTimes 2. M8.1: introPicture에는 수가 없다)
    for (const f of unit) expect([f.text, f.say]).toEqual(f.text === '배' ? ['배', ' 배'] : ['묶음', ' 묶음']);
  });
  test('math.b2.s2 문장은 브리프와 같고, 읽는 말이 맞다', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    const s2 = c.books[1]?.steps[1];
    expect(s2?.id).toBe('math.b2.s2');
    const lines = (s2 as NonNullable<typeof s2>).lines;
    const vars = { a: 8, b: 5, sum: 13, fill: 2, rest: 3 };
    const r = (key: string) => renderLine(lines[key] as LineFragment[], vars);
    expect(r('intro')).toMatchObject({ display: '8개랑 5개를 합쳐 볼까?', speech: '여덟개랑 다섯개를 합쳐 볼까?' });
    expect(r('ask').display).toBe('모두 몇 개일까?');
    expect(r('equation')).toMatchObject({
      display: '8 + 5 = 13 (10 + 3)',
      speech: '팔 더하기 오는 십삼, 십 더하기 삼',
    });
    expect(r('help').display).toBe('같이 세어 볼까?');
  });
  test('math.b4.s1·s4 문장은 확정 문구와 같고 읽는 말이 맞다(×·곱하기는 5단계 밖에 없다)', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    const [s1, , , s4] = c.books[3]?.steps ?? []; // 2단계(뛰어 세기)·3단계(몇씩 몇 묶음)는 따로 시험한다
    const r = (s: typeof s1, key: string, vars: Record<string, number>) => renderLine((s as NonNullable<typeof s>).lines[key] as LineFragment[], vars);
    const v = { n: 12, k: 4, m: 3 };
    expect(r(s1, 'intro', v)).toMatchObject({ display: '12개를 4개씩 담아 볼까?', speech: '열두개를 네개씩 담아 볼까?' });
    expect(r(s1, 'ask', v)).toMatchObject({ display: '4개씩 몇 묶음일까?', speech: '네개씩 몇 묶음일까?' });
    expect(r(s1, 'equation', v)).toMatchObject({ display: '12개는 4개씩 3묶음', speech: '열두개는 네개씩 세 묶음' });
    expect(r(s4, 'intro', v).display).toBe('파란 접시만큼씩 담아 볼까?');
    expect(r(s4, 'fillPlates', v).display).toBe('접시를 꽉 채워 볼까?');
    expect(r(s4, 'ask', v)).toMatchObject({ display: '12는 4의 몇 배일까?', speech: '십이는 사의 몇 배일까?' });
    expect(r(s4, 'equation', v)).toMatchObject({
      display: '12는 4의 3배, 4씩 3묶음은 4의 3배',
      speech: '십이는 사의 세 배, 넷씩 세 묶음은 사의 세 배',
    });
    for (const s of [s1, s4]) expect(JSON.stringify(s?.lines)).not.toMatch(/×|곱하기/);
  });
  test('math.b4.s2 문장은 확정 문구와 같고 읽는 말이 맞다(둘씩·세 묶음, 뛰어 센 수는 고유어, 합은 한자어; ×·곱하기 없음)', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    const s2 = c.books[3]?.steps.find((s) => s.id === 'math.b4.s2');
    if (s2 === undefined) throw new Error('math.b4.s2가 없다');
    const r = (key: string, vars: Record<string, number>) => renderLine(s2.lines[key] as LineFragment[], vars);
    const v = { n: 6, k: 2, m: 3, count: 4 };
    expect(r('intro', v)).toMatchObject({ display: '2씩 뛰어 세어 볼까?', speech: '둘씩 뛰어 세어 볼까?' });
    expect(r('countTick', v)).toMatchObject({ display: '4', speech: '넷' });
    expect(r('countTick', { ...v, count: 30 }).speech).toBe('서른');
    expect(r('ask', v).display).toBe('모두 몇 개일까?');
    expect(r('equation', v)).toMatchObject({ display: '2씩 3묶음은 6', speech: '둘씩 세 묶음은 육' });
    expect(r('equation', { n: 30, k: 10, m: 3, count: 30 }).speech).toBe('열씩 세 묶음은 삼십');
    expect(r('help', v).display).toBe('같이 세어 볼까?');
    expect(JSON.stringify(s2.lines)).not.toMatch(/×|곱하기/);
  });
  test('math.b4.s3 문장은 확정 문구와 같고 읽는 말이 맞다(식은 반복 덧셈, 한자어; ×·곱하기 없음), 부모 확인이 필요하다', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    const s3 = c.books[3]?.steps.find((s) => s.id === 'math.b4.s3');
    if (s3 === undefined) throw new Error('math.b4.s3가 없다');
    expect(s3.mastery).toEqual({ requiredCleanSolves: 3, parentConfirm: true });
    const r = (key: string, vars: Record<string, number>) => renderLine(s3.lines[key] as LineFragment[], vars);
    const v = { n: 12, k: 4, m: 3, r3: 1, r4: 0, r5: 0 };
    expect(r('intro', v)).toMatchObject({ display: '4개씩 3묶음을 만들어 볼까?', speech: '네개씩 세 묶음을 만들어 볼까?' });
    expect(r('explain', v).display).toBe('같은 수씩 담은 접시가 몇 개인지 세어 봐.');
    expect(r('ask', v).display).toBe('모두 몇 개일까?');
    expect(r('equation', v)).toMatchObject({ display: '4 + 4 + 4 = 12', speech: '사 더하기 사 더하기 사는 십이' });
    expect(r('equation', { n: 8, k: 4, m: 2, r3: 0, r4: 0, r5: 0 })).toMatchObject({ display: '4 + 4 = 8', speech: '사 더하기 사는 팔' });
    expect(r('equation', { n: 10, k: 2, m: 5, r3: 1, r4: 1, r5: 1 })).toMatchObject({ display: '2 + 2 + 2 + 2 + 2 = 10', speech: '이 더하기 이 더하기 이 더하기 이 더하기 이는 십' });
    expect(r('help', v).display).toBe('같이 세어 볼까?');
    expect(JSON.stringify(s3.lines)).not.toMatch(/×|곱하기/);
  });
  test('math.b3.s1·s2 문장은 확정 문구와 같고 읽는 말이 맞다(빼기 기호 U+2212, 삼과/이와)', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    const b3 = c.books[2];
    expect(b3?.steps.map((s) => [s.id, s.activity])).toEqual([
      ['math.b3.s1', 'take-away'],
      ['math.b3.s2', 'ten-frame-take'],
      ['math.b3.s3', 'break-ten'],
      ['math.b3.s4', 'to-equation'],
    ]);
    const r = (id: string, key: string, vars: Record<string, number>) => renderLine((b3?.steps.find((s) => s.id === id)?.lines[key]) as LineFragment[], vars);
    expect(r('math.b3.s1', 'intro', { a: 13, b: 2, diff: 11 })).toMatchObject({ display: '13개에서 2개를 덜어 볼까?', speech: '열세개에서 두개를 덜어 볼까?' });
    expect(r('math.b3.s1', 'countTick', { a: 13, b: 2, diff: 11, k: 12 })).toMatchObject({ display: '12', speech: '열둘' });
    expect(r('math.b3.s1', 'ask', {}).display).toBe('몇 개 남았을까?');
    expect(r('math.b3.s1', 'equation', { a: 13, b: 2, diff: 11 })).toMatchObject({ display: '13 − 2 = 11', speech: '십삼 빼기 이는 십일' });
    expect(r('math.b3.s2', 'intro', { a: 10, b: 3, diff: 7 })).toMatchObject({ display: '10개에서 3개를 덜어 볼까?', speech: '열 개에서 세개를 덜어 볼까?' });
    expect(r('math.b3.s2', 'equation', { a: 10, b: 3, diff: 7 })).toMatchObject({ display: '10 − 3 = 7, 10은 3과 7', speech: '십 빼기 삼은 칠, 십은 삼과 칠' });
    expect(r('math.b3.s2', 'equation', { a: 10, b: 2, diff: 8 })).toMatchObject({ display: '10 − 2 = 8, 10은 2와 8', speech: '십 빼기 이는 팔, 십은 이와 팔' });
  });
  test('math.b3.s3 문장은 확정 문구와 같고 읽는 말이 맞다, 부모 확인이 필요하다', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    const s3 = c.books[2]?.steps.find((s) => s.id === 'math.b3.s3');
    expect(s3?.mastery).toEqual({ requiredCleanSolves: 3, parentConfirm: true });
    const r = (key: string, vars: Record<string, number>) => renderLine((s3?.lines[key]) as LineFragment[], vars);
    expect(r('intro', { a: 23, b: 5, diff: 18 })).toMatchObject({ display: '23개에서 5개를 덜어 볼까?', speech: '스물세개에서 다섯개를 덜어 볼까?' });
    expect(r('countTick', { k: 22 })).toMatchObject({ display: '22', speech: '스물둘' });
    expect(r('needUnbundle', {}).display).toBe('낱개가 모자라네! 막대를 풀어 볼까?');
    expect(r('askParts', {}).display).toBe('막대가 몇 개, 낱개가 몇 개 남았을까?');
    expect(r('explain', {})).toMatchObject({ display: '낱개가 모자라면 막대를 풀어 낱개 10개로 바꿔.', speech: '낱개가 모자라면 막대를 풀어 낱개 열 개로 바꿔.' });
    expect(r('equation', { a: 23, b: 5, diff: 18 })).toMatchObject({ display: '23 − 5 = 18', speech: '이십삼 빼기 오는 십팔' });
    expect(r('help', {}).display).toBe('같이 세어 볼까?');
  });
  test('math.b3.s4 문장은 확정 문구와 같고(2권 4단계와 같은 introPicture·askEquation), 생성기는 op "-"', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    const b2s4 = c.books[1]?.steps.find((s) => s.id === 'math.b2.s4');
    const s4 = c.books[2]?.steps.find((s) => s.id === 'math.b3.s4');
    expect(s4?.mastery).toEqual({ requiredCleanSolves: 3, parentConfirm: false });
    expect(s4?.generator).toEqual({ op: '-', a: [11, 30], b: [1, 9], sum: [1, 29], noRepeatLast: 5, eqChoices: { count: 3 }, choices: { count: 3, distractors: [-2, -1, 1, 2] } });
    expect(s4?.lines['introPicture']).toEqual(b2s4?.lines['introPicture']);
    expect(s4?.lines['askEquation']).toEqual(b2s4?.lines['askEquation']);
    expect(s4?.lines['help']).toEqual(b2s4?.lines['help']);
    const r = (key: string, vars: Record<string, number>) => renderLine((s4?.lines[key]) as LineFragment[], vars);
    expect(r('introPicture', {}).display).toBe('그림을 식으로 바꿔 볼까?');
    expect(r('askEquation', {}).display).toBe('어떤 식일까?');
    expect(r('ask', {}).display).toBe('몇 개 남았을까?');
    expect(r('equation', { a: 23, b: 5, sum: 18 })).toMatchObject({ display: '23 − 5 = 18', speech: '이십삼 빼기 오는 십팔' });
    expect(r('help', {}).display).toBe('같이 세어 볼까?');
  });
  test('math.slice.json 통과: 2권은 s2만, 나머지 권은 available:false 또는 비어 있음', () => {
    const c = loadContentFile(join(root, 'content/math.slice.json'));
    expect(c.books.map((b) => [b.id, b.available, b.steps.map((s) => s.id)])).toEqual([
      ['math.b1', false, []],
      ['math.b2', true, ['math.b2.s2']],
      ['math.b3', false, []],
      ['math.b4', false, []],
    ]);
  });
  test('quick 내용은 모든 requiredCleanSolves가 1이고 원본은 그대로', () => {
    const c = loadContentFile(join(root, 'content/math.json'));
    const q = makeQuickContent(c);
    const solves = (d: typeof c): number[] => d.books.flatMap((b) => b.steps.map((s) => s.mastery.requiredCleanSolves));
    expect(solves(q)).toEqual(Array(17).fill(1));
    expect(solves(c)).toEqual(Array(17).fill(3));
    expect(() => validateContent(q)).not.toThrow();
  });
});

describe('3권 sub 생성기·to-equation op(2–4권) 스키마', () => {
  const frag = (text: string, read?: 'native' | 'native-counter' | 'sino'): any => ({ text, voice: null, ...(read === undefined ? {} : { read }) });
  const subStep = (generator: unknown): any => ({
    id: 'math.b3.s1',
    title: '덜어내기·거꾸로 세기',
    activity: 'take-away',
    mastery: { requiredCleanSolves: 3, parentConfirm: false },
    generator,
    lines: {
      intro: [frag('{a}', 'native-counter'), frag('개에서 '), frag('{b}', 'native-counter'), frag('개를 덜어 볼까?')],
      countTick: [frag('{k}', 'native')],
      ask: [frag('몇 개 남았을까?')],
      equation: [frag('{a}', 'sino'), frag(' − '), frag('{b}', 'sino'), frag(' = '), frag('{diff}', 'sino')],
      help: [frag('같이 세어 볼까?')],
    },
  });
  const gen = { a: [5, 29], b: [1, 9], diff: [1, 29], noBorrow: true, noRepeatLast: 5, choices: { count: 3, distractors: [-2, -1, 1, 2] } };
  const withStep = (generator: unknown): any => {
    const d = real();
    d.books.find((b: any) => b.id === 'math.b3').steps = [subStep(generator)];
    return d;
  };

  test('올바른 sub 생성기는 통과한다', () => {
    expect(() => validateContent(withStep(gen))).not.toThrow();
  });
  test('schema: sub 생성기에 mustBorrow와 noBorrow를 함께 쓰면 ContentError', () => {
    const e = rejected(withStep({ ...gen, mustBorrow: true, noBorrow: true }));
    expect(e.path).toMatch(/^books\[\d+\]\.steps\[0\]\.generator/);
  });
  test('sub에는 sum 같은 모르는 필드를 쓸 수 없다', () => {
    expect(rejected(withStep({ ...gen, sum: [1, 29] })).path).toMatch(/generator\.sum$/);
  });
  test('break-ten은 placeChoices가 필요하다', () => {
    const d = withStep(gen);
    d.books.find((b: any) => b.id === 'math.b3').steps[0].activity = 'break-ten';
    expect(rejected(d).path).toMatch(/generator\.placeChoices$/);
  });
  test('새 활동의 필수 줄이 빠지면 그 줄 경로로 거부', () => {
    const d = withStep(gen);
    delete d.books.find((b: any) => b.id === 'math.b3').steps[0].lines.countTick;
    expect(rejected(d).path).toMatch(/lines\.countTick$/);
  });
  test("to-equation의 op는 '-'·'x'만 쓸 수 있다('+'·대문자 'X'는 거부)", () => {
    for (const op of ['+', 'X', '*']) {
      const d = real();
      step(d, 'math.b2.s4').generator.op = op;
      expect(rejected(d).path).toMatch(/generator\.op$/);
    }
  });
  test("op 'x'인 to-equation의 b 범위 최댓값이 GROUP_WORDS 수(5)를 넘으면 generator.b로 거부, 실제 내용은 통과", () => {
    const d = real();
    step(d, 'math.b4.s5').generator.b = [2, 6];
    expect(rejected(d).path).toMatch(/generator\.b$/);
    const d2 = real();
    step(d2, 'math.b4.s5').generator.a = [1, 5];
    expect(rejected(d2).path).toMatch(/generator\.a$/);
    expect(() => validateContent(real())).not.toThrow();
  });
  test("op 'x'인 to-equation은 lines에 readTimes가 있어야 한다, 없으면 그 줄 경로로 거부", () => {
    const d = real();
    expect(() => validateContent(d)).not.toThrow();
    delete step(d, 'math.b4.s5').lines.readTimes;
    expect(rejected(d).path).toMatch(/books\[3\]\.steps\[4\]\.lines\.readTimes$/);
  });
  test("op 'x'인 to-equation의 생성기에는 eqChoices가 없어야 한다(두 줄 카드, M8.1 §1.3): 있으면 generator.eqChoices 경로로 거부", () => {
    const d = real();
    expect(step(d, 'math.b4.s5').generator.eqChoices).toBeUndefined();
    step(d, 'math.b4.s5').generator.eqChoices = { count: 3 };
    expect(rejected(d).path).toBe('books[3].steps[4].generator.eqChoices');
  });
  test("op가 없거나 '-'인 to-equation의 생성기에는 eqChoices가 필수다: 없으면 generator.eqChoices 경로로 거부", () => {
    for (const [id, at] of [['math.b2.s4', 'books[1].steps[3]'], ['math.b3.s4', 'books[2].steps[3]']] as const) {
      const d = real();
      delete step(d, id).generator.eqChoices;
      expect(rejected(d).path).toBe(`${at}.generator.eqChoices`);
    }
  });
  test("op가 없거나 '-'인 to-equation은 readTimes 없이도 통과한다(2·3권 4단계)", () => {
    const d = real();
    expect(step(d, 'math.b2.s4').lines.readTimes).toBeUndefined();
    expect(step(d, 'math.b3.s4').lines.readTimes).toBeUndefined();
    expect(() => validateContent(d)).not.toThrow();
  });
  test("to-equation 줄의 omitIfZero는 활동 변수(r3·r4·r5)여야 한다: 실제 내용(math.b4.s5의 r3·r4·r5)은 통과, 모르는 변수 'zz'는 그 조각 경로로 거부", () => {
    const d = real();
    expect(() => validateContent(d)).not.toThrow();
    step(d, 'math.b4.s5').lines.equation[0].omitIfZero = 'zz';
    expect(rejected(d).path).toMatch(/lines\.equation\[0\]\.omitIfZero$/);
  });
});
