// place-value-build의 뷰: 만들기(build)는 공통 3D 블록 뷰, 그림(picture)은 평평한 SVG 그림이다.
// 어느 쪽인지는 새 문제 신호(reset의 problemKey "build:23" / "picture:23")로 안다.
import { layout } from '../../../logic/activities/placeValueBuild.js';
import type { Effect, PieceView, SlotView } from '../../../logic/activities/contract.js';
import type { ActivityView, Bounds, Stage } from '../contract.js';
import { boundsOfPoints, createBlockView, includeRod } from './blockView.js';
import { createPictureView } from './pictureView.js';

/** 화면에 꼭 들어와야 하는 범위: 매트 칸·공급대, 그리고 위아래로 긴 막대. */
export function boundsOf(pieces: PieceView[], slots: SlotView[]): Bounds {
  return includeRod(boundsOfPoints([...slots.map((s) => s.center), ...pieces.map((p) => p.home), layout.rodSupply, layout.unitSupply]), layout.rodSupply);
}

export const isPictureKey = (problemKey: string): boolean => problemKey.startsWith('picture:');

export function createPlaceValueBuildView(): ActivityView {
  const blocks = createBlockView({ bounds: boundsOf });
  const flat = createPictureView();
  let picture = false;

  return {
    mount(stage: Stage): void {
      blocks.mount(stage);
      flat.mount(stage);
    },
    reset(problemKey): void {
      picture = isPictureKey(problemKey);
      blocks.reset(problemKey);
      flat.reset(problemKey); // 만들기 문제로 넘어가면 그림을 걷어 낸다(그림이면 render가 다시 그린다)
    },
    render(pieces, slots): void {
      if (picture) flat.render(pieces, slots);
      else blocks.render(pieces, slots);
    },
    async play(e: Effect, pace?: (i: number) => Promise<void>): Promise<void> {
      return picture ? flat.play(e, pace) : blocks.play(e, pace);
    },
    onIntent: (cb) => blocks.onIntent(cb),
    piecePos: (id) => blocks.piecePos?.(id) ?? null,
    unmount(): void {
      flat.unmount();
      blocks.unmount();
    },
  };
}
