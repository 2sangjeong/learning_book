// 강 활동(take-away·ten-frame-take)의 3D 뷰: 공통 블록 뷰에 막대·틀·강 칸이 보이는 범위를 건넨다. 강의 파란 띠·덜어 낸 색은 T39.
import type { PieceView, SlotView } from '../../../logic/activities/contract.js';
import type { ActivityView, Bounds } from '../contract.js';
import { boundsOfPoints, createBlockView, includeRod } from './blockView.js';

/** 화면에 꼭 들어와야 하는 범위: 틀·강 칸(slots)과 막대 자리(막대는 y 방향으로 길다). */
function boundsOf(pieces: PieceView[], slots: SlotView[]): Bounds {
  const rods = pieces.filter((p) => p.kind === 'rod').map((p) => p.home);
  return rods.reduce(includeRod, boundsOfPoints([...slots.map((s) => s.center), ...rods]));
}

export const createRiverView = (): ActivityView => createBlockView({ bounds: boundsOf });
