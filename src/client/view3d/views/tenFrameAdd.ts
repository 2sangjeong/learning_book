// ten-frame-add의 3D 뷰: 공통 블록 뷰에 틀·낱개 홈·막대 자리가 보이는 범위를 건넨다.
import type { PieceView, SlotView, Vec2 } from '../../../logic/activities/contract.js';
import type { ActivityView, Bounds } from '../contract.js';
import { boundsOfPoints, createBlockView, includeRod } from './blockView.js';

export { BUNDLE_MS, grabRadius, MOVE_MS } from './blockView.js';

/** 막대의 홈(frame.ts 규약: 틀 왼쪽 x = -2). 막대는 로직 y 방향으로 길다. */
const ROD_HOME: Vec2 = { x: -2, y: 0.5 };

/** 화면에 꼭 들어와야 하는 범위: 틀·낱개 홈·막대 자리. */
function boundsOf(pieces: PieceView[], slots: SlotView[]): Bounds {
  return includeRod(boundsOfPoints([...slots.map((s) => s.center), ...pieces.map((p) => p.home), ROD_HOME]), ROD_HOME);
}

export const createTenFrameAddView = (): ActivityView => createBlockView({ bounds: boundsOf });
