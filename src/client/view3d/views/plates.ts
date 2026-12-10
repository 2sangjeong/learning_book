// 접시 활동(make-groups·times-of, 이어서 skip-count·build-groups)의 3D 뷰: 공통 블록 뷰에 최대 배치가 보이는 범위를 건넨다.
// 원판·칸 갱신과 `plate:{i}` 강조는 이 뷰의 몫이다(T47). 지금은 범위만 잡는다.
import { MAX_PLATES, PLATE_PITCH, REF_CENTER, pileHome, plateView } from '../../../logic/activities/plateCore.js';
import type { ActivityView, Bounds } from '../contract.js';
import { createBlockView } from './blockView.js';

const MAX_PILE = 28; // 더미 4줄(i % 7, 3 + ⌊i / 7⌋)
const MAX_DISC = plateView('max', { x: 0, y: 0 }, 9, 'open', true).radius; // 3×3칸 접시(몇씩 몇 묶음)가 가장 크다

/**
 * 화면에 꼭 들어와야 하는 범위: 최대 배치(기준 접시 + 접시 5개 + 더미 4줄)를 처음 한 번 잡는다.
 * 문제마다 접시 수가 달라도 카메라가 움직이지 않게, 조각·칸과 상관없이 같은 범위다.
 */
export function boundsOf(): Bounds {
  return {
    minX: REF_CENTER.x - MAX_DISC,
    maxX: (MAX_PLATES - 1) * PLATE_PITCH + MAX_DISC,
    minY: -MAX_DISC,
    maxY: pileHome(MAX_PILE - 1).y + 0.5,
  };
}

export const createPlatesView = (): ActivityView => createBlockView({ bounds: boundsOf });
