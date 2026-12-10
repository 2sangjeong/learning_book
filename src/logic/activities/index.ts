import type { ActivityType } from '../problem.js';
import type { ActivityDef } from './contract.js';
import { breakTen } from './breakTen.js';
import { buildGroups } from './buildGroups.js';
import { bundleTen } from './bundleTen.js';
import { combine } from './combine.js';
import { countObjects } from './countObjects.js';
import { crossTen } from './crossTen.js';
import { makeGroups } from './makeGroups.js';
import { placeValueBuild } from './placeValueBuild.js';
import { skipCount } from './skipCount.js';
import { takeAway } from './takeAway.js';
import { tenFrameAdd } from './tenFrameAdd.js';
import { tenFrameFill } from './tenFrameFill.js';
import { tenFrameTake } from './tenFrameTake.js';
import { timesOf } from './timesOf.js';
import { toEquation } from './toEquation.js';

export type * from './contract.js';
export { snapTarget } from './snap.js';
export { createFrame, isFull } from './frame.js';

/** 1·2권 8단계 활동, 3권 강 활동(take-away·ten-frame-take·break-ten), 4권 접시 활동(make-groups·skip-count·build-groups·times-of)이 등록되어 있다. */
export const activities: Partial<Record<ActivityType, ActivityDef>> = {
  'break-ten': breakTen as unknown as ActivityDef,
  'build-groups': buildGroups as unknown as ActivityDef,
  'bundle-ten': bundleTen as unknown as ActivityDef,
  combine: combine as unknown as ActivityDef,
  'count-objects': countObjects as unknown as ActivityDef,
  'cross-ten': crossTen as unknown as ActivityDef,
  'make-groups': makeGroups as unknown as ActivityDef,
  'place-value-build': placeValueBuild as unknown as ActivityDef,
  'skip-count': skipCount as unknown as ActivityDef,
  'ten-frame-add': tenFrameAdd as unknown as ActivityDef,
  'ten-frame-fill': tenFrameFill as unknown as ActivityDef,
  'ten-frame-take': tenFrameTake as unknown as ActivityDef,
  'take-away': takeAway as unknown as ActivityDef,
  'times-of': timesOf as unknown as ActivityDef,
  'to-equation': toEquation as unknown as ActivityDef,
};
