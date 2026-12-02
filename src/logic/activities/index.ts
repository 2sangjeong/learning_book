import type { ActivityType } from '../problem.js';
import type { ActivityDef } from './contract.js';
import { bundleTen } from './bundleTen.js';
import { combine } from './combine.js';
import { countObjects } from './countObjects.js';
import { crossTen } from './crossTen.js';
import { placeValueBuild } from './placeValueBuild.js';
import { tenFrameAdd } from './tenFrameAdd.js';
import { tenFrameFill } from './tenFrameFill.js';

export type * from './contract.js';
export { snapTarget } from './snap.js';
export { createFrame, isFull } from './frame.js';

/** 구현된 활동만 들어 있다(T18이 나머지를 추가). */
export const activities: Partial<Record<ActivityType, ActivityDef>> = {
  'bundle-ten': bundleTen as unknown as ActivityDef,
  combine: combine as unknown as ActivityDef,
  'count-objects': countObjects as unknown as ActivityDef,
  'cross-ten': crossTen as unknown as ActivityDef,
  'place-value-build': placeValueBuild as unknown as ActivityDef,
  'ten-frame-add': tenFrameAdd as unknown as ActivityDef,
  'ten-frame-fill': tenFrameFill as unknown as ActivityDef,
};
