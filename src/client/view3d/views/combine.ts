// combine의 3D 뷰: 공통 블록 뷰에 a의 막대·낱개 자리와 b 더미가 보이는 범위를 건넨다.
import { layout } from '../../../logic/activities/combine.js';
import type { PieceView, SlotView } from '../../../logic/activities/contract.js';
import type { ActivityView, Bounds } from '../contract.js';
import { boundsOfPoints, createBlockView, includeRod } from './blockView.js';

/** 화면에 꼭 들어와야 하는 범위: 낱개 자리·b 더미·막대. */
export const boundsOf = (pieces: PieceView[], slots: SlotView[]): Bounds =>
  includeRod(boundsOfPoints([...slots.map((s) => s.center), ...pieces.map((p) => p.home)]), layout.rodHome(0));

export const createCombineView = (): ActivityView => createBlockView({ bounds: boundsOf });
