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
export interface EquationGen {
  /** 없으면 덧셈. '-'면 sum은 식의 값(차)이다. */
  op?: '-';
  a: Range;
  b: Range;
  sum: Range;
  noRepeatLast: number;
  eqChoices: { count: number };
  choices: ChoiceSpec;
}
export type GeneratorConfig = CountGen | FillGen | BundleGen | PlaceValueGen | AddGen | SubGen | EquationGen;
