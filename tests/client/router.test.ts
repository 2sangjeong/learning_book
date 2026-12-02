import { expect, test } from 'vitest';
import { formatRoute, parseRoute, type Route } from '../../src/client/router.js';

test('router: 해시를 길로 바꾸고 되돌린다', () => {
  const routes: Route[] = [
    { name: 'setup' },
    { name: 'profiles' },
    { name: 'map', profileId: 'p1' },
    { name: 'step', profileId: 'p1', stepId: 'math.b2.s2', explain: false },
    { name: 'step', profileId: 'p1', stepId: 'math.b2.s2', explain: true },
    { name: 'parent' },
    { name: 'settings', profileId: 'p1' },
  ];
  for (const r of routes) expect(parseRoute(formatRoute(r))).toEqual(r);
  expect(formatRoute({ name: 'step', profileId: 'p1', stepId: 's', explain: true })).toBe('#/step/p1/s/explain');
});

test('router: 모르는 해시는 아이 선택으로, #/settings만 있어도 설정 길', () => {
  expect(parseRoute('')).toEqual({ name: 'profiles' });
  expect(parseRoute('#/nope/1')).toEqual({ name: 'profiles' });
  expect(parseRoute('#/map')).toEqual({ name: 'profiles' });
  expect(parseRoute('#/settings')).toEqual({ name: 'settings', profileId: '' });
  expect(parseRoute('#/map/a%20b')).toEqual({ name: 'map', profileId: 'a b' });
});
