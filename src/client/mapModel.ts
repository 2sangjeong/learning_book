import type { ContentDoc } from '../content/types.js';
import { bookComplete, nextStep, type ProgressMap, type StepState } from '../logic/mastery.js';
import type { StepId } from '../logic/problem.js';
import type { StepMode } from './router.js';

export interface MapRegion {
  bookId: string;
  title: string;
  icon: string;
  available: boolean;
  /** 권을 끝내면 지도에 계속 남는 도장 */
  stamp: boolean;
  /** 도장이 있는 권의 조형물 그림 경로. 없으면 null */
  sculpture: string | null;
  steps: Array<{ id: StepId; state: StepState }>;
}

/** 길 지도 모양. progress는 서버가 잠금 규칙을 적용해 준 값이다. */
export function mapModel(content: ContentDoc, progress: ProgressMap): MapRegion[] {
  return content.books.map((b) => {
    const stamp = b.available && bookComplete(b, progress);
    return {
      bookId: b.id,
      title: b.title,
      icon: b.icon,
      available: b.available,
      stamp,
      sculpture: stamp ? `/sculptures/${b.id}.svg` : null,
      steps: b.steps.map((s) => ({ id: s.id, state: progress[s.id]?.state ?? 'locked' })),
    };
  });
}

/** 권 완료 카드를 보여 줄 권: 도장이 있는데 서버에 book_complete가 아직 없는 첫 권. 없으면 null. */
export function pendingBookCard(regions: MapRegion[], shownBookIds: readonly string[]): string | null {
  return regions.find((r) => r.stamp && !shownBookIds.includes(r.bookId))?.bookId ?? null;
}

export type DotAction = 'play' | 'review' | 'explain' | 'peek' | 'none';

/** 지도 동그라미를 눌렀을 때 할 일. 끝낸 단계는 복습, 잠긴 단계는 부모 PIN 뒤 미리 하기, 쓸 수 없는 권은 아무 일도 없다. */
export function dotAction(state: StepState, bookAvailable: boolean): DotAction {
  switch (state) {
    case 'open':
      return 'play';
    case 'complete':
      return 'review';
    case 'awaitingConfirm':
      return 'explain';
    case 'locked':
      return bookAvailable ? 'peek' : 'none';
  }
}

/** 2026-12-11 켬(아빠 '1~3 진행해'; 개발 중 2026-12-09에는 보류). true면 잠긴 단계 미리 하기가 부모 PIN과 메모리 허가를 거친다. */
export const PEEK_NEEDS_PIN = true;

/**
 * 단계 화면에 들어갈 수 있는가. peek는 PIN이 필요 없으면(needsPin=false) 잠긴 단계에도 들어가고, 필요하면 메모리 허가가 있어야 한다.
 * normal·review는 잠긴 단계에 들어가지 못한다(주소를 직접 쳐도).
 */
export function canEnterStep(state: StepState, mode: StepMode, hasGrant: boolean, needsPin: boolean): boolean {
  if (mode === 'peek') return !needsPin || hasGrant;
  return state !== 'locked';
}

/**
 * 서버 진도로 확인한 단계 상태에 맞는 실제 모드. 서버는 mode가 있는 풀이를 진도에 세지 않으므로, 옛 주소(뒤로 가기·홈 화면 앱 복원·직접 입력)로
 * 열린 단계를 peek로, 끝나지 않은 단계를 review로 열면 푼 것이 조용히 사라진다: peek는 잠긴 단계에서만, review는 끝낸 단계에서만 그대로 쓰고
 * 아니면 normal로 바꾼다. 상태를 모르면(진도를 못 받음) null: 확인할 수 없는 review·peek는 열지 않는다(normal은 지금처럼 그대로 연다).
 */
export function effectiveMode(state: StepState | undefined, mode: StepMode): StepMode | null {
  if (mode === 'normal') return 'normal';
  if (state === undefined) return null;
  if (mode === 'peek') return state === 'locked' ? 'peek' : 'normal';
  return state === 'complete' ? 'review' : 'normal';
}

/** "이어서 하기"가 갈 곳. 설명 대기(awaitingConfirm) 단계가 있으면 설명 화면, 아니면 nextStep. */
export function resumeTarget(
  content: ContentDoc,
  progress: ProgressMap,
  interaction: 'drag' | 'tap',
): { stepId: StepId; mode: 'play' | 'explain' } | null {
  for (const b of content.books) {
    for (const s of b.steps) if (progress[s.id]?.state === 'awaitingConfirm') return { stepId: s.id, mode: 'explain' };
  }
  const id = nextStep(content, progress, interaction);
  return id === null ? null : { stepId: id, mode: 'play' };
}
