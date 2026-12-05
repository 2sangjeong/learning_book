import { ContentError } from '../content/errors.js';
import type { Rng } from './rng.js';

export interface ChoiceSpec {
  count: number;
  distractors: number[];
}

/** 정답 1개 + 오답 count-1개를 섞어 돌려준다. 오답 후보가 모자라면 ±3, ±4 … 순으로 범위 끝까지 넓힌다. */
export function makeChoices(answer: number, spec: ChoiceSpec, range: [number, number], rng: Rng): number[] {
  const [lo, hi] = range;
  const need = spec.count - 1;
  const pool: number[] = [];
  const add = (v: number): void => {
    if (v >= lo && v <= hi && v !== answer && !pool.includes(v)) pool.push(v);
  };
  for (const d of spec.distractors) add(answer + d);
  for (let k = 3; pool.length < need && k <= hi - lo; k++) {
    add(answer - k);
    add(answer + k);
  }
  if (pool.length < need) {
    throw new ContentError('choices', `범위 [${lo},${hi}]에서 정답 ${answer}의 오답 ${need}개를 만들 수 없음`);
  }
  return rng.shuffle([answer, ...rng.shuffle(pool).slice(0, need)]);
}
