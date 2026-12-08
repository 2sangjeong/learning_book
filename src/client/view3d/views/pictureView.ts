// 평평한 SVG 그림만 보여 주는 뷰(블록은 움직이지 않는다). place-value-build의 그림 문제와 to-equation이 쓴다.
import type { Effect } from '../../../logic/activities/contract.js';
import { type ActivityView, HIGHLIGHT_MS, type Stage } from '../contract.js';
import { createPictureOverlay, type PictureOverlay } from './pictureOverlay.js';

const wait = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createPictureView(): ActivityView {
  let overlay: PictureOverlay | null = null;
  return {
    mount(stage: Stage): void {
      const host = stage.canvas.parentElement;
      overlay = host === null ? null : createPictureOverlay(host);
    },
    reset(): void {
      overlay?.hide();
    },
    render(pieces, _slots, scene): void {
      overlay?.show(pieces, scene ?? null);
    },
    /** 같이 세기만 그린다: 조각을 하나씩 강조한다. */
    async play(e: Effect, pace?: (i: number) => Promise<void>): Promise<void> {
      if (e.t !== 'countTogether') return;
      for (const [i, id] of e.highlight.entries()) {
        overlay?.highlight(id);
        await (pace === undefined ? wait(HIGHLIGHT_MS) : pace(i));
      }
      overlay?.highlight(null);
    },
    onIntent: () => undefined, // 조작이 없다
    piecePos: () => null,
    unmount(): void {
      overlay?.dispose();
      overlay = null;
    },
  };
}
