import type { Problem } from '../logic/problem.js';

/** 숫자 카드 화면 모양. null이면 이 문제는 카드로 묻지 않는다(만들기 등은 활동 화면이 맡는다). */
export type ChoiceSpec =
  | { kind: 'number'; choices: number[] }
  | { kind: 'places'; tens: number[]; ones: number[] }
  | { kind: 'equations'; choices: Array<{ a: number; b: number; op?: '+' | '-' }> };

/** askStage: 한 문제에서 여러 번 묻는 활동(그림 → 식)의 지금 단계. */
export function choiceSpecFor(p: Problem, askStage?: 'equation' | 'sum'): ChoiceSpec | null {
  switch (p.kind) {
    case 'count':
    case 'fill':
    case 'picture':
    case 'groups':
      return { kind: 'number', choices: p.choices };
    case 'bundle':
      return { kind: 'places', tens: p.tensChoices, ones: p.onesChoices };
    case 'add':
    case 'sub':
      return p.tensChoices !== undefined && p.onesChoices !== undefined
        ? { kind: 'places', tens: p.tensChoices, ones: p.onesChoices }
        : { kind: 'number', choices: p.choices };
    case 'equation':
      return askStage === 'sum' ? { kind: 'number', choices: p.choices } : { kind: 'equations', choices: p.eqChoices };
    case 'compare': // 더미를 눌러 답한다(카드 없음)
    case 'build':
      return null;
  }
}
