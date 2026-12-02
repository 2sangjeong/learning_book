// cross-ten의 3D 뷰: 공통 블록 뷰에 틀·낱개 홈·(만들어질 것까지의) 막대 자리가 보이는 범위를 건넨다.
import type { PieceView, SlotView } from '../../../logic/activities/contract.js';
import { FRAME_SIZE, rodHome } from '../../../logic/activities/frame.js';
import type { ActivityView, Bounds } from '../contract.js';
import { boundsOfPoints, createBlockView, includeRod } from './blockView.js';

/** 화면에 꼭 들어와야 하는 범위: 틀·낱개 홈·합이 되었을 때의 막대 자리(막대는 y 방향으로 길다). 막대 하나 = 낱개 10개로 쳐서 센다. */
function boundsOf(pieces: PieceView[], slots: SlotView[]): Bounds {
  const total = pieces.reduce((n, p) => n + (p.kind === 'rod' ? FRAME_SIZE : 1), 0);
  const rods = Array.from({ length: Math.floor(total / FRAME_SIZE) }, (_, i) => rodHome(i));
  return rods.reduce(includeRod, boundsOfPoints([...slots.map((s) => s.center), ...pieces.map((p) => p.home), ...rods]));
}

export const createCrossTenView = (): ActivityView => createBlockView({ bounds: boundsOf });
