// count-objects의 3D 뷰: 줄 10칸과 흩어진 낱개 또는 두 더미. 낱개는 끌어 놓거나(drag) 눌러 보내고(tap), 더미는 눌러 답한다.
import { pileOf } from '../../../logic/activities/countObjects.js';
import type { ActivityView } from '../contract.js';
import { boundsOfPoints, createBlockView } from './blockView.js';

export const createCountObjectsView = (interaction: 'drag' | 'tap'): ActivityView =>
  createBlockView({
    interaction,
    pileOf,
    bounds: (pieces, slots) => boundsOfPoints([...slots.map((s) => s.center), ...pieces.map((p) => p.home)]),
  });
