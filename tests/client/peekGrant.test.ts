import { afterEach, expect, test } from 'vitest';
import { clearPeek, grantPeek, hasPeek } from '../../src/client/peekGrant.js';

// 미리 하기 허가는 메모리에 하나만 둔다. 시험끼리 섞이지 않게 매번 지운다.
afterEach(() => clearPeek());

test('처음에는 허가가 없다', () => {
  expect(hasPeek('a', 's')).toBe(false);
});

test('grantPeek 뒤에는 그 아이·그 단계만 true', () => {
  grantPeek('a', 's');
  expect(hasPeek('a', 's')).toBe(true);
  expect(hasPeek('a', 't')).toBe(false); // 다른 단계
  expect(hasPeek('b', 's')).toBe(false); // 다른 아이
});

test('두 번째 grantPeek는 앞 허가를 대신한다', () => {
  grantPeek('a', 's');
  grantPeek('b', 't');
  expect(hasPeek('a', 's')).toBe(false);
  expect(hasPeek('b', 't')).toBe(true);
});

test('clearPeek 뒤에는 false, 허가가 없을 때 지워도 괜찮다', () => {
  grantPeek('a', 's');
  clearPeek();
  expect(hasPeek('a', 's')).toBe(false);
  expect(() => clearPeek()).not.toThrow();
});
