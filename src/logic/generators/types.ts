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
export interface EquationGen {
  a: Range;
  b: Range;
  sum: Range;
  noRepeatLast: number;
  eqChoices: { count: number };
  choices: ChoiceSpec;
}
export type GeneratorConfig = CountGen | FillGen | BundleGen | PlaceValueGen | AddGen | EquationGen;
