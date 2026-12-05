import { describe, expect, test } from 'vitest';
import { hasFinalConsonant, pickParticle, readNumber } from '../../src/logic/korean.js';

// 구현과 독립으로 손으로 쓴 1–30 표: [n, 고유어, 고유어(개 앞), 한자어]
const KOREAN_TABLE: Array<[number, string, string, string]> = [
  [1, '하나', '한', '일'],
  [2, '둘', '두', '이'],
  [3, '셋', '세', '삼'],
  [4, '넷', '네', '사'],
  [5, '다섯', '다섯', '오'],
  [6, '여섯', '여섯', '육'],
  [7, '일곱', '일곱', '칠'],
  [8, '여덟', '여덟', '팔'],
  [9, '아홉', '아홉', '구'],
  [10, '열', '열', '십'],
  [11, '열하나', '열한', '십일'],
  [12, '열둘', '열두', '십이'],
  [13, '열셋', '열세', '십삼'],
  [14, '열넷', '열네', '십사'],
  [15, '열다섯', '열다섯', '십오'],
  [16, '열여섯', '열여섯', '십육'],
  [17, '열일곱', '열일곱', '십칠'],
  [18, '열여덟', '열여덟', '십팔'],
  [19, '열아홉', '열아홉', '십구'],
  [20, '스물', '스무', '이십'],
  [21, '스물하나', '스물한', '이십일'],
  [22, '스물둘', '스물두', '이십이'],
  [23, '스물셋', '스물세', '이십삼'],
  [24, '스물넷', '스물네', '이십사'],
  [25, '스물다섯', '스물다섯', '이십오'],
  [26, '스물여섯', '스물여섯', '이십육'],
  [27, '스물일곱', '스물일곱', '이십칠'],
  [28, '스물여덟', '스물여덟', '이십팔'],
  [29, '스물아홉', '스물아홉', '이십구'],
  [30, '서른', '서른', '삼십'],
];

test.each([
  [1, '하나', '한', '일'], [2, '둘', '두', '이'], [3, '셋', '세', '삼'], [4, '넷', '네', '사'], [5, '다섯', '다섯', '오'],
  [10, '열', '열', '십'], [11, '열하나', '열한', '십일'], [12, '열둘', '열두', '십이'], [13, '열셋', '열세', '십삼'],
  [19, '열아홉', '열아홉', '십구'], [20, '스물', '스무', '이십'], [21, '스물하나', '스물한', '이십일'],
  [22, '스물둘', '스물두', '이십이'], [29, '스물아홉', '스물아홉', '이십구'], [30, '서른', '서른', '삼십'], [0, '영', '영', '영'],
])('readNumber(%i)', (n, nat, cnt, sino) => {
  expect(readNumber(n, 'native')).toBe(nat);
  expect(readNumber(n, 'native-counter')).toBe(cnt);
  expect(readNumber(n, 'sino')).toBe(sino);
});

test('1–30 전 구간 표(90칸)', () => {
  expect(KOREAN_TABLE).toHaveLength(30);
  let cells = 0;
  for (const [n, nat, cnt, sino] of KOREAN_TABLE) {
    expect(readNumber(n, 'native'), `native ${n}`).toBe(nat);
    expect(readNumber(n, 'native-counter'), `counter ${n}`).toBe(cnt);
    expect(readNumber(n, 'sino'), `sino ${n}`).toBe(sino);
    cells += 3;
  }
  expect(cells).toBe(90);
});

test('31–99: 십의 자리 이름과 개 앞 형태', () => {
  expect(readNumber(40, 'native')).toBe('마흔');
  expect(readNumber(50, 'native-counter')).toBe('쉰');
  expect(readNumber(60, 'native')).toBe('예순');
  expect(readNumber(70, 'native')).toBe('일흔');
  expect(readNumber(80, 'native')).toBe('여든');
  expect(readNumber(99, 'native')).toBe('아흔아홉');
  expect(readNumber(91, 'native-counter')).toBe('아흔한');
  expect(readNumber(99, 'sino')).toBe('구십구');
  expect(readNumber(55, 'sino')).toBe('오십오');
});

test('범위 밖 RangeError', () => {
  expect(() => readNumber(100, 'sino')).toThrow(RangeError);
  expect(() => readNumber(1.5, 'native')).toThrow(RangeError);
  expect(() => readNumber(-1, 'native-counter')).toThrow(RangeError);
  expect(() => readNumber(Number.NaN, 'sino')).toThrow(RangeError);
});

describe('pickParticle', () => {
  test.each([
    ['이랑/랑', '여덟', '이랑'], ['이랑/랑', '하나', '랑'], ['을/를', '오', '를'], ['을/를', '다섯', '을'],
    ['은/는', '오', '는'], ['은/는', '십삼', '은'], ['이/가', '둘', '이'], ['이/가', '셋', '이'],
    ['과/와', '하나', '와'], ['과/와', '열', '과'],
  ])('pickParticle(%s, %s)', (pair, prev, want) => expect(pickParticle(pair, prev)).toBe(want));

  test('5쌍 × 받침 있음/없음', () => {
    const pairs = ['이랑/랑', '을/를', '이/가', '은/는', '과/와'];
    for (const pair of pairs) {
      const [withFinal, without] = pair.split('/');
      expect(pickParticle(pair, '열')).toBe(withFinal);
      expect(pickParticle(pair, '하나')).toBe(without);
    }
  });

  test('모르는 쌍이면 Error', () => {
    expect(() => pickParticle('로/으로', '하나')).toThrow(Error);
  });
});

test('hasFinalConsonant: 마지막 한글 음절 기준, 한글이 없으면 false', () => {
  expect(hasFinalConsonant('열')).toBe(true);
  expect(hasFinalConsonant('하나')).toBe(false);
  expect(hasFinalConsonant('다섯 ')).toBe(true);
  expect(hasFinalConsonant('')).toBe(false);
  expect(hasFinalConsonant('abc')).toBe(false);
});
