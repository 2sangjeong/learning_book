import { describe, expect, test } from 'vitest';
import { activities } from '../../../src/logic/activities/index.js';

describe('registry', () => {
  test('등록된 활동 이름(1·2권 8개 + 3권 강 활동 3개 + 4권 접시 활동 4개)', () => {
    expect(Object.keys(activities).sort()).toEqual([
      'break-ten',
      'build-groups',
      'bundle-ten',
      'combine',
      'count-objects',
      'cross-ten',
      'make-groups',
      'place-value-build',
      'skip-count',
      'take-away',
      'ten-frame-add',
      'ten-frame-fill',
      'ten-frame-take',
      'times-of',
      'to-equation',
    ]);
  });
  test('활동의 type은 등록 이름과 같다', () => {
    for (const [name, def] of Object.entries(activities)) expect(def?.type, name).toBe(name);
  });
});
