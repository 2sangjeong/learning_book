// ten-frame-fill의 3D 뷰: 공통 블록 뷰에 틀과 낱개 홈이 보이는 범위를 건넨다(막대는 쓰지 않는다).
import type { PieceView, SlotView } from '../../../logic/activities/contract.js';
import type { ActivityView, Bounds } from '../contract.js';
import { boundsOfPoints, createBlockView } from './blockView.js';

const boundsOf = (pieces: PieceView[], slots: SlotView[]): Bounds => boundsOfPoints([...slots.map((s) => s.center), ...pieces.map((p) => p.home)]);

export const createTenFrameFillView = (): ActivityView => createBlockView({ bounds: boundsOf });
