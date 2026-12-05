import { describe, expect, test } from 'vitest';
import { activities } from '../../src/logic/activities/index.js';
import { ROD_LENGTH } from '../../src/client/view3d/blocks.js';
import { pictureShapes, pictureViewBox } from '../../src/client/view3d/views/pictureOverlay.js';
import { boundsOf, isPictureKey } from '../../src/client/view3d/views/placeValueBuild.js';

const def = activities['place-value-build']!;
const stateOf = (kind: 'build' | 'picture', n: number) =>
  def.init(kind === 'build' ? { kind, n } : { kind, n, choices: [n - 10, n, n + 10] }, { interaction: 'drag' });

describe('그림 모양', () => {
  test('조각마다 모양 하나: 막대 2·낱개 3이면 막대 모양 2개와 점 3개, 위치는 조각의 홈', () => {
    const pieces = def.pieces(stateOf('picture', 23));
    const shapes = pictureShapes(pieces);
    expect(shapes.map((s) => s.kind)).toEqual(['rod', 'rod', 'unit', 'unit', 'unit']);
    expect(shapes.map((s) => [s.x, s.y])).toEqual(pieces.map((p) => [p.home.x, p.home.y]));
  });
  test('viewBox는 막대 길이와 점을 모두 담고 여유가 있다', () => {
    const shapes = pictureShapes(def.pieces(stateOf('picture', 23)));
    const box = pictureViewBox(shapes)!;
    for (const s of shapes) {
      const hy = s.kind === 'rod' ? ROD_LENGTH / 2 : 0.4;
      expect(box.y).toBeLessThan(s.y - hy);
      expect(box.y + box.h).toBeGreaterThan(s.y + hy);
      expect(box.x).toBeLessThan(s.x);
      expect(box.x + box.w).toBeGreaterThan(s.x);
    }
  });
  test('그릴 것이 없으면 viewBox도 없다', () => {
    expect(pictureViewBox([])).toBeNull();
  });
});

describe('만들기 화면 범위', () => {
  test('매트 칸·공급대·긴 막대가 모두 들어온다', () => {
    const s = stateOf('build', 23);
    const b = boundsOf(def.pieces(s), def.slots(s));
    for (const slot of def.slots(s)) {
      expect(slot.center.x).toBeGreaterThan(b.minX);
      expect(slot.center.x).toBeLessThan(b.maxX);
      expect(slot.center.y).toBeGreaterThan(b.minY);
      expect(slot.center.y).toBeLessThan(b.maxY);
    }
    for (const p of def.pieces(s)) {
      expect(p.home.x).toBeGreaterThan(b.minX);
      expect(p.home.x).toBeLessThan(b.maxX);
    }
    expect(b.maxY - b.minY).toBeGreaterThan(ROD_LENGTH);
  });
  test('문제 키로 그림 문제인지 가른다', () => {
    expect(isPictureKey('picture:23')).toBe(true);
    expect(isPictureKey('build:23')).toBe(false);
  });
});
