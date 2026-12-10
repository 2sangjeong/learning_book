import { expect, test } from 'vitest';
import { renderLine } from '../../src/logic/lines.js';

test('세기 문장', () => {
  const r = renderLine(
    [
      { text: '{a}', read: 'native-counter', voice: null },
      { text: '개랑 ', voice: null },
      { text: '{b}', read: 'native-counter', voice: null },
      { text: '개를 합쳐 볼까?', voice: null },
    ],
    { a: 8, b: 5 },
  );
  expect(r.display).toBe('8개랑 5개를 합쳐 볼까?');
  expect(r.speech).toBe('여덟개랑 다섯개를 합쳐 볼까?');
  expect(r.voices).toEqual([null, null, null, null]);
});

test('omitIfZero: 변수가 0이면 조각(화면·읽기·음성 칸)을 통째로 건너뛴다', () => {
  const frags = [
    { text: '{n}', read: 'sino' as const, voice: null },
    { text: ' = ', say: '은/는 ', voice: null },
    { text: '막대 ', voice: null },
    { text: '{tens}', read: 'native-counter' as const, voice: null },
    { text: '개', voice: 'v1' },
    { text: ', 낱개 ', voice: null, omitIfZero: 'ones' },
    { text: '{ones}', read: 'native-counter' as const, voice: null, omitIfZero: 'ones' },
    { text: '개', voice: 'v2', omitIfZero: 'ones' },
  ];
  const zero = renderLine(frags, { n: 20, tens: 2, ones: 0 });
  expect(zero.display).toBe('20 = 막대 2개');
  expect(zero.speech).toBe('이십은 막대 두개');
  expect(zero.voices).toEqual([null, null, null, null, 'v1']); // 건너뛴 조각의 칸도 없다
  const some = renderLine(frags, { n: 23, tens: 2, ones: 3 });
  expect(some.display).toBe('23 = 막대 2개, 낱개 3개');
  expect(some.speech).toBe('이십삼은 막대 두개, 낱개 세개');
  expect(some.voices).toHaveLength(8); // 건너뛰지 않으면 조각마다 한 칸
});

test('omitIfZero가 모르는 변수면 Error', () => {
  expect(() => renderLine([{ text: '가', voice: null, omitIfZero: 'zzz' }], { a: 1 })).toThrow(/모르는 변수: zzz/);
});

test('식 읽기: 팔 더하기 오는 십삼', () => {
  const r = renderLine(
    [
      { text: '{a}', read: 'sino', voice: null },
      { text: ' + ', say: ' 더하기 ', voice: null },
      { text: '{b}', read: 'sino', voice: null },
      { text: ' = ', say: '은/는 ', voice: null },
      { text: '{sum}', read: 'sino', voice: null },
    ],
    { a: 8, b: 5, sum: 13 },
  );
  expect(r.display).toBe('8 + 5 = 13');
  expect(r.speech).toBe('팔 더하기 오는 십삼');
});

test('조사는 앞 조각을 실제로 읽는 말의 받침으로 고른다 (이/가, 은/는, 이랑/랑)', () => {
  const frags = (pair: string) => [
    { text: '{a}', read: 'native' as const, voice: null },
    { text: pair + ' 많아', voice: null },
  ];
  expect(renderLine(frags('이/가'), { a: 2 }).speech).toBe('둘이 많아');
  expect(renderLine(frags('이/가'), { a: 5 }).speech).toBe('다섯이 많아');
  expect(renderLine(frags('이/가'), { a: 1 }).speech).toBe('하나가 많아');
  expect(renderLine(frags('이랑/랑'), { a: 8 }).speech).toBe('여덟이랑 많아');
  // display에는 쌍 표기가 그대로 남는다(내용 작성 규칙상 화면용 text에는 쌍을 쓰지 않는다)
  expect(renderLine(frags('은/는'), { a: 0 }).speech).toBe('영은 많아');
});

test('0은 모든 읽기 방식에서 영', () => {
  for (const read of ['native', 'native-counter', 'sino'] as const) {
    expect(renderLine([{ text: '{n}', read, voice: null }], { n: 0 }).speech).toBe('영');
  }
});

test('voiceIndex가 있으면 숫자 조각 음성 경로를 채운다', () => {
  const r = renderLine(
    [
      { text: '{a}', read: 'native-counter', voice: null },
      { text: '개 있어', voice: 'v/fixed.mp3' },
      { text: '{b}', read: 'sino', voice: null },
    ],
    { a: 8, b: 5 },
    { 여덟: 'v/8n.mp3' },
  );
  expect(r.voices).toEqual(['v/8n.mp3', 'v/fixed.mp3', null]);
});

test('모르는 변수면 Error', () => {
  expect(() => renderLine([{ text: '{c}', read: 'sino', voice: null }], {})).toThrow(/c/);
});

test('숫자 조각에 read가 없으면 Error', () => {
  expect(() => renderLine([{ text: '{a}', voice: null }], { a: 1 })).toThrow(Error);
});

test('조사 쌍 앞에 읽는 말이 없으면 Error', () => {
  expect(() => renderLine([{ text: '은/는 ', voice: null }], {})).toThrow(Error);
});

test('자리표시자는 조각 전체일 때만 쓴다', () => {
  const r = renderLine([{ text: 'x{a}y', voice: null }], {});
  expect(r.display).toBe('x{a}y');
  expect(r.speech).toBe('x{a}y');
});

test('글자 맨 앞 "과/와 "는 화면에도 앞 읽는 말에 맞춘다(삼과 / 이와)', () => {
  const frags = [
    { text: '{b}', read: 'sino' as const, voice: null },
    { text: '과/와 ', voice: null },
    { text: '{diff}', read: 'sino' as const, voice: null },
  ];
  const sam = renderLine(frags, { b: 3, diff: 7 });
  expect(sam.display).toBe('3과 7');
  expect(sam.speech).toBe('삼과 칠');
  const two = renderLine(frags, { b: 2, diff: 8 });
  expect(two.display).toBe('2와 8');
  expect(two.speech).toBe('이와 팔');
});

test('글자 맨 앞 조사 쌍 앞에 읽는 말이 없으면 Error', () => {
  expect(() => renderLine([{ text: '과/와 ', voice: null }], {})).toThrow(/조사 쌍 앞에 읽는 말이 없다/);
});
