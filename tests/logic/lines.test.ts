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
