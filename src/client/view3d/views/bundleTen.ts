// bundle-ten의 3D 뷰: 공통 블록 뷰에 틀·낱개 홈·낱개 자리·만들어질 막대 자리가 모두 보이는 범위를 건넨다.
import { rodHome } from '../../../logic/activities/bundleTen.js';
import type { PieceView, SlotView } from '../../../logic/activities/contract.js';
import { FRAME_SIZE } from '../../../logic/activities/frame.js';
import { ROD_LENGTH } from '../blocks.js';
import type { ActivityView, Bounds } from '../contract.js';
import { boundsOfPoints, createBlockView } from './blockView.js';

/** 화면에 꼭 들어와야 하는 범위: 틀·낱개 홈·낱개 수만큼 만들어질 막대 자리(막대는 y 방향으로 길다). */
function boundsOf(pieces: PieceView[], slots: SlotView[]): Bounds {
  const rods = Array.from({ length: Math.floor(pieces.filter((p) => p.kind === 'unit').length / FRAME_SIZE) }, (_, i) => rodHome(i));
  const b = boundsOfPoints([...slots.map((s) => s.center), ...pieces.map((p) => p.home), ...rods]);
  for (const r of rods) {
    b.minY = Math.min(b.minY, r.y - ROD_LENGTH / 2 - 0.1);
    b.maxY = Math.max(b.maxY, r.y + ROD_LENGTH / 2 + 0.1);
  }
  return b;
}

export const createBundleTenView = (): ActivityView => createBlockView({ bounds: boundsOf });
