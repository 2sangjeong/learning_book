import type { ChoiceSpec } from '../choices.js';

export type Range = [number, number];
export type { ChoiceSpec };
export interface PlaceChoices {
  tens: ChoiceSpec;
  ones: ChoiceSpec;
}

export interface CountGen {
  n: Range;
  compare?: { left: Range; right: Range };
  compareRate?: number;
  noRepeatLast: number;
  choices: ChoiceSpec;
}
export interface FillGen {
  a: Range;
  noRepeatLast: number;
  choices: ChoiceSpec;
}
export interface BundleGen {
  n: Range;
  noRepeatLast: number;
  placeChoices: PlaceChoices;
}
export interface PlaceValueGen {
  n: Range;
  pictureRate: number;
  noRepeatLast: number;
  choices: ChoiceSpec;
}
export interface AddGen {
  a: Range;
  b: Range;
  sum: Range;
  mustCrossTen?: boolean;
  noCrossTen?: boolean;
  noRepeatLast: number;
  choices: ChoiceSpec;
  placeChoices?: PlaceChoices;
}
export interface SubGen {
  a: Range;
  b: Range;
  diff: Range;
  /** 받아내림이 있는 문제만(a % 10 < b) */
  mustBorrow?: boolean;
  /** 받아내림이 없는 문제만 */
  noBorrow?: boolean;
  noRepeatLast: number;
  choices: ChoiceSpec;
  placeChoices?: PlaceChoices;
}
interface EquationGenBase {
  a: Range;
  b: Range;
  sum: Range;
  noRepeatLast: number;
  choices: ChoiceSpec;
}
/**
 * 그림을 식으로. op가 없으면 덧셈, '-'면 sum은 식의 값(차): 식 카드(eqChoices)로 묻는다.
 * 'x'(4권 5단계)면 sum은 곱(a·b)이고, 식 카드 대신 "□개씩 □묶음" 두 줄 카드(a·b 범위의 정수 전부)로 묻는다(M8.1 §1.3). 그래서 eqChoices가 없다.
 */
export type EquationGen = (EquationGenBase & { op?: '-'; eqChoices: { count: number } }) | (EquationGenBase & { op: 'x'; eqChoices?: never });
/** 4권: k개씩 m묶음(n = k·m). make-groups·skip-count·build-groups·times-of가 쓴다. */
export interface GroupsGen {
  /** 한 묶음의 수 */
  k: Range;
  /** 있으면 k가 이 값들 중 하나인 문제만(뛰어 세기: 2·5·10) */
  kIn?: number[];
  /** 묶음 수 */
  m: Range;
  /** 곱 n = k·m의 범위 */
  n: Range;
  /** 묻는 값: m(몇 묶음) 또는 n(모두 몇 개) */
  answer: 'm' | 'n';
  /** 'k'면 오답 distractors에 k를 곱한다(이웃한 뛰어 세기 수) */
  choicesUnit?: 'k';
  noRepeatLast: number;
  choices: ChoiceSpec;
}
export type GeneratorConfig = CountGen | FillGen | BundleGen | PlaceValueGen | AddGen | SubGen | EquationGen | GroupsGen;
