// 블록·그림이 함께 쓰는 치수(로직 칸 단위, 낱개 간격 PITCH = 1.0). 3D 뷰(blocks.ts), 평면 그림(pictureOverlay.ts), 그림 배치(equationLayout.ts)가 한 곳에서 가져간다.
export const UNIT_SIZE = 0.9;
export const PITCH = 1.0;
/** 막대 = 낱개 10개 길이(칸 간격 포함해 10칸에서 틈 하나를 뺀 길이) */
export const ROD_LENGTH = 10 * PITCH - (PITCH - UNIT_SIZE);
/** 평면 그림: 막대 폭의 절반, 점 반지름 */
export const ROD_HALF = 0.45;
export const UNIT_RADIUS = 0.4;
