// L7 숙달 · 진도 · 잠금. 서버(T8)와 클라이언트(T9)가 함께 쓰는 단일 규칙 원본이다.
import type { BookDef, ContentDoc, StepDef } from '../content/types.js';
import { TAP_SUPPORTED, type StepId } from './problem.js';

export type StepState = 'locked' | 'open' | 'awaitingConfirm' | 'complete';
export interface StepProgress {
  stepId: StepId;
  cleanKeys: string[];
  state: StepState;
  completedAt?: string;
  confirmedAt?: string;
}
export type ProgressMap = Record<StepId, StepProgress>;

export class MasteryError extends Error {
  constructor(readonly code: 'not-ready') {
    super(`숙달 오류: ${code}`);
    this.name = 'MasteryError';
  }
}

/**
 * 풀이 한 번을 반영한다. open 단계에서만 센다(잠금·확인 대기·완료 단계는 그대로 돌려준다).
 * clean이면서 새 키일 때만 cleanKeys에 더하고, N개가 되면 부모 확인 여부에 따라 넘어간다.
 */
export function applySolve(p: StepProgress, step: StepDef, ev: { problemKey: string; clean: boolean; ts: string }): StepProgress {
  if (p.state !== 'open' || !ev.clean || p.cleanKeys.includes(ev.problemKey)) return p;
  const cleanKeys = [...p.cleanKeys, ev.problemKey];
  if (cleanKeys.length < step.mastery.requiredCleanSolves) return { ...p, cleanKeys };
  return { ...p, cleanKeys, state: step.mastery.parentConfirm ? 'awaitingConfirm' : 'complete', completedAt: ev.ts };
}

/** 부모 확인. awaitingConfirm이 아니면 MasteryError('not-ready'). */
export function applyConfirm(p: StepProgress, _step: StepDef, ts: string): StepProgress {
  if (p.state !== 'awaitingConfirm') throw new MasteryError('not-ready');
  return { ...p, state: 'complete', confirmedAt: ts };
}

/** 저장된 진도에 잠금 규칙을 적용한다. 목록에 없던 단계도 항목을 만든다. 완료·확인 대기 상태는 그대로 둔다. */
export function computeUnlocks(content: ContentDoc, progress: ProgressMap, interaction: 'drag' | 'tap'): ProgressMap {
  const out: ProgressMap = {};
  let priorBooksDone = true; // 앞선 사용 가능한 권이 모두 complete인가
  for (const book of content.books) {
    let prevDone = true; // 같은 권에서 직전 단계가 complete인가
    for (const step of book.steps) {
      const stored = progress[step.id];
      let state: StepState;
      if (stored?.state === 'complete' || stored?.state === 'awaitingConfirm') {
        state = stored.state;
      } else if (!book.available) {
        state = 'locked';
      } else if (interaction === 'tap') {
        state = TAP_SUPPORTED.has(step.activity) ? 'open' : 'locked';
      } else {
        state = priorBooksDone && prevDone ? 'open' : 'locked';
      }
      out[step.id] = { ...(stored ?? { stepId: step.id, cleanKeys: [] }), state };
      prevDone = state === 'complete';
    }
    if (book.available) priorBooksDone = priorBooksDone && bookComplete(book, out);
  }
  return out;
}

/** 지금 할 단계: 첫 open이면서 완료되지 않은 단계. 없으면 null. */
export function nextStep(content: ContentDoc, progress: ProgressMap, interaction: 'drag' | 'tap'): StepId | null {
  const unlocked = computeUnlocks(content, progress, interaction);
  for (const book of content.books) {
    for (const step of book.steps) if (unlocked[step.id]?.state === 'open') return step.id;
  }
  return null;
}

/** 권의 모든 단계가 complete인가. 단계가 없는 권은 완료가 아니다. */
export function bookComplete(book: BookDef, progress: ProgressMap): boolean {
  return book.steps.length > 0 && book.steps.every((s) => progress[s.id]?.state === 'complete');
}
