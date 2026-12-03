import { expect, test } from 'vitest';
import { PARENT_ROUTES } from '../../src/server/routes/parent.js';
import { makeApp, setupPin } from './helpers.js';

test('PARENT_ROUTES는 API 표의 🔒 경로 5+1개를 담는다', () => {
  expect(PARENT_ROUTES).toEqual(
    expect.arrayContaining([
      { method: 'POST', url: '/api/profiles' },
      { method: 'PUT', url: '/api/profiles/:id' },
      { method: 'PUT', url: '/api/profiles/:id/settings' },
      { method: 'POST', url: '/api/profiles/:id/steps/:stepId/confirm' },
      { method: 'GET', url: '/api/parent/summary' },
    ]),
  );
  expect(PARENT_ROUTES).toHaveLength(5);
});

test('K15: /voice 경로는 PIN 없이 쓰는 경로라 PARENT_ROUTES에 없다', () => {
  expect(PARENT_ROUTES.some((r) => r.url.includes('/voice'))).toBe(false);
});

test.each(PARENT_ROUTES)('K15: %o 토큰 없으면 403', async (r) => {
  const h = await makeApp();
  const url = r.url.replace(':id', 'p1').replace(':stepId', 'math.b1.s1');
  const none = await h.app.inject({ method: r.method as 'GET', url });
  expect(none.statusCode).toBe(403);
  const wrong = await h.app.inject({ method: r.method as 'GET', url, headers: { 'x-parent-token': 'f'.repeat(64) } });
  expect(wrong.statusCode).toBe(403);
  // 유효한 토큰이면 403이 아니다(경로 계약은 다른 테스트가 확인)
  const token = await setupPin(h);
  const ok = await h.app.inject({ method: r.method as 'GET', url, headers: { 'x-parent-token': token }, payload: {} });
  expect(ok.statusCode).not.toBe(403);
  await h.app.close();
});
