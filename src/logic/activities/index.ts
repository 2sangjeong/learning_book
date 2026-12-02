import type { ActivityType } from '../problem.js';
import type { ActivityDef } from './contract.js';
import { bundleTen } from './bundleTen.js';
import { combine } from './combine.js';
import { countObjects } from './countObjects.js';
import { crossTen } from './crossTen.js';
import { placeValueBuild } from './placeValueBuild.js';
import { tenFrameAdd } from './tenFrameAdd.js';
import { tenFrameFill } from './tenFrameFill.js';
import { toEquation } from './toEquation.js';

export type * from './contract.js';
export { snapTarget } from './snap.js';
export { createFrame, isFull } from './frame.js';

/** 8단계 활동이 모두 등록되어 있다. */
export const activities: Partial<Record<ActivityType, ActivityDef>> = {
  'bundle-ten': bundleTen as unknown as ActivityDef,
  combine: combine as unknown as ActivityDef,
  'count-objects': countObjects as unknown as ActivityDef,
  'cross-ten': crossTen as unknown as ActivityDef,
  'place-value-build': placeValueBuild as unknown as ActivityDef,
  'ten-frame-add': tenFrameAdd as unknown as ActivityDef,
  'ten-frame-fill': tenFrameFill as unknown as ActivityDef,
  'to-equation': toEquation as unknown as ActivityDef,
};
