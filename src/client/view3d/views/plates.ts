// 접시 활동(make-groups·skip-count·build-groups·times-of)의 3D 뷰: 공통 블록 뷰에 최대 배치가 보이는 범위와 뛰어 세기의 누르기를 건넨다.
// 원판(render의 plates)·칸 숨김(showSlots false)·`plate:{i}` 강조는 공통 블록 뷰가 그린다: 원판과 칸은 render마다, 카메라는 새 문제의 첫 render에만.
import type { PieceView, SlotView } from '../../../logic/activities/contract.js';
import { MAX_PLATES, PLATE_PITCH, PLATE_ZONE_REF, REF_CENTER, pileHome, plateView } from '../../../logic/activities/plateCore.js';
import { skipGroupOf } from '../../../logic/activities/skipCount.js';
import type { ActivityView, Bounds } from '../contract.js';
import { createBlockView, includeRod } from './blockView.js';

const MAX_PILE = 28; // 더미 4줄(i % 7, 4.2 + ⌊i / 7⌋)
const MAX_DISC = plateView('max', { x: 0, y: 0 }, 9, 'open', true).radius; // 3×3칸 접시(몇씩 몇 묶음)가 가장 크다

/**
 * 화면에 꼭 들어와야 하는 범위: 그 활동의 최대 배치(접시 5개 + 더미 4줄, 몇의 몇 배는 기준 접시까지)를 처음 한 번 잡는다.
 * 문제마다 접시 수가 달라도 카메라가 움직이지 않게, 조각 수·칸 수와 상관없이 활동마다 같은 범위다.
 * 기준 접시는 몇의 몇 배에만 있고(칸 zone `plate:ref`가 문제마다 늘 있다) 접시 줄 위에 있어 위쪽(minY)만 넓힌다. 다른 접시 활동은 접시 줄 원판 끝에서 시작한다[최종 검토·M8.1].
 * 막대(뛰어 세기 10씩)는 y 방향으로 길어서, 있으면 막대 자리를 더 담는다.
 */
export function boundsOf(pieces: PieceView[] = [], slots: SlotView[] = []): Bounds {
  const reference = slots.some((s) => s.zone === PLATE_ZONE_REF);
  const base: Bounds = {
    minX: -MAX_DISC,
    maxX: (MAX_PLATES - 1) * PLATE_PITCH + MAX_DISC,
    minY: (reference ? REF_CENTER.y : 0) - MAX_DISC,
    maxY: pileHome(MAX_PILE - 1).y + 0.5,
  };
  return pieces.filter((p) => p.kind === 'rod').reduce((b, p) => includeRod(b, p.home), base);
}

/** 누를 수 있는 고정 조각: 뛰어 세기의 접시 블록·막대(skip-count 밖의 조각 id는 해당 없다). */
export const isSkipPiece = (pieceId: string): boolean => skipGroupOf(pieceId) !== null;

const PLATE_ID = /^plate:(\d+)$/;
/** 뛰어 세기: 원판 `plate:{g}` 안을 누르면 그 접시의 첫 블록 `g{g}u0`을 누른 것으로 본다(기준 접시 등 다른 원판은 null). */
export function skipPieceOfPlate(plateId: string): string | null {
  const m = PLATE_ID.exec(plateId);
  return m === null ? null : `g${m[1]}u0`;
}

/** 같은 수씩 묶기·몇씩 몇 묶음·몇의 몇 배: 끌기만(누르기 없음). */
export const createPlatesView = (): ActivityView => createBlockView({ bounds: boundsOf });
/** 뛰어 세기: 블록·막대 누르기, 원판 안 어디를 눌러도 그 접시를 센다. */
export const createSkipCountView = (): ActivityView => createBlockView({ bounds: boundsOf, tappable: isSkipPiece, tapPlate: skipPieceOfPlate });
