import type { EquationOp, Problem } from '../logic/problem.js';

/** 숫자 카드 화면 모양. null이면 이 문제는 카드로 묻지 않는다(만들기 등은 활동 화면이 맡는다). */
export type ChoiceSpec =
  | { kind: 'number'; choices: number[] }
  | { kind: 'places'; tens: number[]; ones: number[] }
  | { kind: 'equations'; choices: Array<{ a: number; b: number; op?: EquationOp }> }
  /** 곱하기 그림을 식으로(4권 5단계): "□개씩"(each)·"□묶음"(groups) 두 줄에서 한 장씩 고르면 답 { a, b, op: 'x' }(M8.1 §1.3). */
  | { kind: 'groupsOf'; each: number[]; groups: number[] };

const OP_GLYPH: Record<EquationOp, string> = { '+': '+', '-': '\u2212', x: '\u00d7' }; // 빼기는 U+2212, 곱하기는 U+00D7(4권 5단계에서만 보인다)

/** 식 카드 글자: "17 + 8", "23 − 5", "4 × 3". op가 없으면 덧셈. */
export function equationLabel(e: { a: number; b: number; op?: EquationOp }): string {
  return `${e.a} ${OP_GLYPH[e.op ?? '+']} ${e.b}`;
}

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
      if (askStage === 'sum') return { kind: 'number', choices: p.choices };
      if (p.op === 'x') {
        // 4권 5단계는 두 줄 카드. 스키마(schema.ts)와 생성기가 두 배열을 늘 채우므로 없으면 잘못된 문제다.
        if (p.eachChoices === undefined || p.groupChoices === undefined) throw new Error('곱하기 식 문제에는 eachChoices·groupChoices가 있어야 한다');
        return { kind: 'groupsOf', each: p.eachChoices, groups: p.groupChoices };
      }
      return { kind: 'equations', choices: p.eqChoices };
    case 'compare': // 더미를 눌러 답한다(카드 없음)
    case 'build':
      return null;
  }
}
