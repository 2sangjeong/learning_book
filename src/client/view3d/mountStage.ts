import type { ActivityView, Stage } from './contract.js';
import { createStage } from './stage.js';

/**
 * 무대를 만들고 view에 붙인다. 실패하면(WebGL 없음, mount가 던짐) 오류를 console.error로 남기고
 * 이미 만든 것을 정리한 뒤 null을 돌려준다. 호출한 쪽이 안내 문구를 보여 준다.
 */
export function mountStage(
  canvas: HTMLCanvasElement,
  view: ActivityView,
  create: (canvas: HTMLCanvasElement) => Stage = createStage,
): Stage | null {
  let stage: Stage | null = null;
  try {
    stage = create(canvas);
    view.mount(stage);
    return stage;
  } catch (e) {
    console.error(e);
    if (stage !== null) {
      try {
        view.unmount();
        stage.dispose();
      } catch (e2) {
        console.error(e2);
      }
    }
    return null;
  }
}
