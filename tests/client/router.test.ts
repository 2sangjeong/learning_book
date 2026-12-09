import { expect, test } from 'vitest';
import { formatRoute, parseRoute, type Route } from '../../src/client/router.js';

test('router: 해시를 길로 바꾸고 되돌린다', () => {
  const routes: Route[] = [
    { name: 'setup' },
    { name: 'profiles' },
    { name: 'map', profileId: 'p1' },
    { name: 'step', profileId: 'p1', stepId: 'math.b2.s2', explain: false, mode: 'normal' },
    { name: 'step', profileId: 'p1', stepId: 'math.b2.s2', explain: true, mode: 'normal' },
    { name: 'step', profileId: 'p1', stepId: 'math.b2.s2', explain: false, mode: 'review' },
    { name: 'step', profileId: 'p1', stepId: 'math.b2.s3', explain: false, mode: 'peek' },
    { name: 'parent' },
    { name: 'settings', profileId: 'p1' },
  ];
  for (const r of routes) expect(parseRoute(formatRoute(r))).toEqual(r);
  expect(formatRoute({ name: 'step', profileId: 'p1', stepId: 's', explain: true, mode: 'normal' })).toBe('#/step/p1/s/explain');
  expect(formatRoute({ name: 'step', profileId: 'p1', stepId: 's', explain: false, mode: 'review' })).toBe('#/step/p1/s/review');
  expect(formatRoute({ name: 'step', profileId: 'p1', stepId: 's', explain: false, mode: 'peek' })).toBe('#/step/p1/s/peek');
  // 옛 주소는 그대로 열린다
  expect(parseRoute('#/step/p1/s')).toEqual({ name: 'step', profileId: 'p1', stepId: 's', explain: false, mode: 'normal' });
  expect(parseRoute('#/step/p1/s/explain')).toEqual({ name: 'step', profileId: 'p1', stepId: 's', explain: true, mode: 'normal' });
  expect(parseRoute('#/step/p1/s/whatever')).toEqual({ name: 'step', profileId: 'p1', stepId: 's', explain: false, mode: 'normal' });
});

test('router: 모르는 해시는 아이 선택으로, #/settings만 있어도 설정 길', () => {
  expect(parseRoute('')).toEqual({ name: 'profiles' });
  expect(parseRoute('#/nope/1')).toEqual({ name: 'profiles' });
  expect(parseRoute('#/map')).toEqual({ name: 'profiles' });
  expect(parseRoute('#/settings')).toEqual({ name: 'settings', profileId: '' });
  expect(parseRoute('#/map/a%20b')).toEqual({ name: 'map', profileId: 'a b' });
});
