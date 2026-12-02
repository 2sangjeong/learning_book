import type { Problem } from '../logic/problem.js';

/** 숫자 카드 화면 모양. null이면 이 문제는 카드로 묻지 않는다(만들기 등은 활동 화면이 맡는다). */
export type ChoiceSpec =
  | { kind: 'number'; choices: number[] }
  | { kind: 'places'; tens: number[]; ones: number[] }
  | { kind: 'side' };

export function choiceSpecFor(p: Problem): ChoiceSpec | null {
  switch (p.kind) {
    case 'count':
    case 'fill':
    case 'picture':
      return { kind: 'number', choices: p.choices };
    case 'compare':
      return { kind: 'side' };
    case 'bundle':
      return { kind: 'places', tens: p.tensChoices, ones: p.onesChoices };
    case 'add':
      return p.tensChoices !== undefined && p.onesChoices !== undefined
        ? { kind: 'places', tens: p.tensChoices, ones: p.onesChoices }
        : { kind: 'number', choices: p.choices };
    case 'equation':
    case 'build':
      return null;
  }
}
