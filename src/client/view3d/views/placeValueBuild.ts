// place-value-build의 뷰: 만들기(build)는 공통 3D 블록 뷰, 그림(picture)은 평평한 SVG 그림이다.
// 어느 쪽인지는 새 문제 신호(reset의 problemKey "build:23" / "picture:23")로 안다.
import { layout } from '../../../logic/activities/placeValueBuild.js';
import type { Effect, PieceView, SlotView } from '../../../logic/activities/contract.js';
import { ROD_LENGTH } from '../blocks.js';
import type { ActivityView, Bounds, Stage } from '../contract.js';
import { boundsOfPoints, createBlockView, HIGHLIGHT_MS } from './blockView.js';
import { createPictureOverlay, type PictureOverlay } from './pictureOverlay.js';

/** 화면에 꼭 들어와야 하는 범위: 매트 칸·공급대, 그리고 위아래로 긴 막대. */
export function boundsOf(pieces: PieceView[], slots: SlotView[]): Bounds {
  const b = boundsOfPoints([...slots.map((s) => s.center), ...pieces.map((p) => p.home), layout.rodSupply, layout.unitSupply]);
  b.minY = Math.min(b.minY, layout.rodSupply.y - ROD_LENGTH / 2 - 0.1);
  b.maxY = Math.max(b.maxY, layout.rodSupply.y + ROD_LENGTH / 2 + 0.1);
  return b;
}

export const isPictureKey = (problemKey: string): boolean => problemKey.startsWith('picture:');

const wait = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createPlaceValueBuildView(): ActivityView {
  const blocks = createBlockView({ bounds: boundsOf });
  let overlay: PictureOverlay | null = null;
  let picture = false;

  return {
    mount(stage: Stage): void {
      blocks.mount(stage);
      const host = stage.canvas.parentElement;
      overlay = host === null ? null : createPictureOverlay(host);
    },
    reset(problemKey): void {
      picture = isPictureKey(problemKey);
      blocks.reset(problemKey);
      if (!picture) overlay?.hide();
    },
    render(pieces, slots): void {
      if (picture) overlay?.show(pieces);
      else blocks.render(pieces, slots);
    },
    async play(e: Effect): Promise<void> {
      if (!picture) return blocks.play(e);
      if (e.t !== 'countTogether') return;
      for (const id of e.highlight) {
        overlay?.highlight(id);
        await wait(HIGHLIGHT_MS);
      }
      overlay?.highlight(null);
    },
    onIntent: (cb) => blocks.onIntent(cb),
    piecePos: (id) => blocks.piecePos?.(id) ?? null,
    unmount(): void {
      overlay?.dispose();
      overlay = null;
      blocks.unmount();
    },
  };
}
