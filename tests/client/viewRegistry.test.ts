import { describe, expect, test } from 'vitest';
import { activities } from '../../src/logic/activities/index.js';
import type { ActivityType } from '../../src/logic/problem.js';
import { makeView, viewFactories } from '../../src/client/view3d/views/index.js';

describe('활동 ↔ 3D 뷰 등록', () => {
  test('로직에 등록된 활동마다 뷰가 있다(반대도 마찬가지)', () => {
    expect(Object.keys(viewFactories).sort()).toEqual(Object.keys(activities).sort());
  });
  test('makeView는 조작 방식마다 ActivityView를 만든다', () => {
    for (const type of Object.keys(viewFactories) as ActivityType[]) {
      for (const mode of ['drag', 'tap'] as const) {
        const v = makeView(type, mode);
        for (const m of ['mount', 'reset', 'render', 'play', 'onIntent', 'unmount'] as const) expect(typeof v[m], `${type}.${m}`).toBe('function');
      }
    }
  });
  test('뷰가 없는 활동은 오류', () => {
    expect(() => makeView('nope' as ActivityType, 'drag')).toThrow(/뷰가 없는 활동: nope/);
  });
});
