import { beforeEach, expect } from 'vitest';

// 단언이 하나도 없는 테스트는 실패시킨다(빈 테스트 금지).
beforeEach(() => {
  expect.hasAssertions();
});
