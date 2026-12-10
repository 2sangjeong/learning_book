// 활동 유형 → 3D 뷰. 로직의 activities와 같은 활동이 모두 여기에도 있어야 한다.
import type { ActivityType } from '../../../logic/problem.js';
import type { ActivityView } from '../contract.js';
import { createBreakTenView } from './breakTen.js';
import { createBundleTenView } from './bundleTen.js';
import { createCombineView } from './combine.js';
import { createCountObjectsView } from './countObjects.js';
import { createCrossTenView } from './crossTen.js';
import { createPictureView } from './pictureView.js';
import { createPlaceValueBuildView } from './placeValueBuild.js';
import { createPlatesView, createSkipCountView } from './plates.js';
import { createRiverView } from './river.js';
import { createTenFrameAddView } from './tenFrameAdd.js';
import { createTenFrameFillView } from './tenFrameFill.js';

export const viewFactories: Partial<Record<ActivityType, (interaction: 'drag' | 'tap') => ActivityView>> = {
  'break-ten': createBreakTenView,
  'build-groups': createPlatesView,
  'bundle-ten': createBundleTenView,
  combine: createCombineView,
  'count-objects': createCountObjectsView,
  'cross-ten': createCrossTenView,
  'make-groups': createPlatesView,
  'place-value-build': createPlaceValueBuildView,
  'skip-count': createSkipCountView,
  'ten-frame-add': createTenFrameAddView,
  'ten-frame-fill': createTenFrameFillView,
  'ten-frame-take': createRiverView,
  'take-away': createRiverView,
  'times-of': createPlatesView,
  'to-equation': createPictureView,
};

export function makeView(type: ActivityType, interaction: 'drag' | 'tap'): ActivityView {
  const factory = viewFactories[type];
  if (factory === undefined) throw new Error(`뷰가 없는 활동: ${type}`);
  return factory(interaction);
}
