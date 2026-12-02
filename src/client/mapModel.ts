import type { ContentDoc } from '../content/types.js';
import { bookComplete, nextStep, type ProgressMap, type StepState } from '../logic/mastery.js';
import type { StepId } from '../logic/problem.js';

export interface MapRegion {
  bookId: string;
  title: string;
  icon: string;
  available: boolean;
  /** 권을 끝냈을 때 한 번만 보이는 도장 */
  stamp: boolean;
  steps: Array<{ id: StepId; state: StepState }>;
}

/** 길 지도 모양. progress는 서버가 잠금 규칙을 적용해 준 값이다. */
export function mapModel(content: ContentDoc, progress: ProgressMap): MapRegion[] {
  return content.books.map((b) => ({
    bookId: b.id,
    title: b.title,
    icon: b.icon,
    available: b.available,
    stamp: b.available && bookComplete(b, progress),
    steps: b.steps.map((s) => ({ id: s.id, state: progress[s.id]?.state ?? 'locked' })),
  }));
}

/** 서버 진도(잠금 규칙 적용)에서 이 단계가 잠겨 있는가. 주소를 직접 쳐서 들어오는 것을 막는 데 쓴다. */
export function isStepLocked(progress: ProgressMap, stepId: StepId): boolean {
  return progress[stepId]?.state === 'locked';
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
