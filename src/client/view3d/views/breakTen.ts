// break-ten의 3D 뷰: 공통 블록 뷰에 막대·틀 두 개·강 칸이 보이는 범위를 건네고, 막대를 누를 수 있게 한다(누르면 { t: 'tap' }, 풀지는 로직이 정한다).
// 막대가 풀려 사라져도 화면이 움직이지 않도록, 범위는 풀리기 전(처음 배치)의 막대 자리를 모두 포함해 잡는다(블록 뷰는 새 문제를 그릴 때만 fit한다).
// 강의 파란 판·덜어 낸 색·풀린 낱개의 움직임(from → 칸)은 공통 블록 뷰가 그린다.
import type { PieceView, SlotView } from '../../../logic/activities/contract.js';
import { rodHome } from '../../../logic/activities/frame.js';
import type { ActivityView, Bounds } from '../contract.js';
import { boundsOfPoints, createBlockView, includeRod } from './blockView.js';

/**
 * 풀기 전 막대 자리: 지금 막대 + (풀린 낱개 u…가 있으면 풀려 사라진 막대 하나). 막대는 r0…이고 처음 자리는 rodHome(0…).
 * 누른 막대는 어느 것이든 된다(시험·시뮬레이션은 r0을 누른다): 몇 번 막대가 풀렸든 처음 막대 수 = 지금 막대 + 1이므로
 * rodHome(0…처음 막대 수 − 1)이 처음 막대 자리를 모두 담는다.
 */
function initialRodHomes(pieces: PieceView[]): PieceView['home'][] {
  const now = pieces.filter((p) => p.kind === 'rod').length;
  const gone = pieces.some((p) => p.id.startsWith('u')) ? 1 : 0;
  return Array.from({ length: now + gone }, (_, i) => rodHome(i));
}

/** 화면에 꼭 들어와야 하는 범위: 두 틀·강 칸(slots)과 처음 막대 자리(막대는 y 방향으로 길다). */
export function boundsOf(pieces: PieceView[], slots: SlotView[]): Bounds {
  const rods = initialRodHomes(pieces);
  return rods.reduce(includeRod, boundsOfPoints([...slots.map((s) => s.center), ...rods]));
}

/** 누를 수 있는 고정 조각: 막대(r0…). 낱개는 끈다. */
export const isRodId = (pieceId: string): boolean => /^r\d+$/.test(pieceId);

export const createBreakTenView = (): ActivityView => createBlockView({ bounds: boundsOf, tappable: isRodId });
