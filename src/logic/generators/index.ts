import { ContentError } from '../../content/errors.js';
import type { StepDef } from '../../content/types.js';
import { makeChoices } from '../choices.js';
import { MAX_PRODUCT, problemKey, type Problem } from '../problem.js';
import type { Rng } from '../rng.js';
import { enumerateSpace, type ProblemSeed } from './space.js';
import type {
  AddGen,
  BundleGen,
  CountGen,
  EquationGen,
  FillGen,
  GroupsGen,
  PlaceValueGen,
  SubGen,
} from './types.js';

export { enumerateSpace, type ProblemSeed } from './space.js';
export { makeChoices } from '../choices.js';
export type * from './types.js';

export interface Generator {
  next(): Problem;
}

const FULL: [number, number] = [0, 30];
const TENS: [number, number] = [0, 3];
const ONES: [number, number] = [0, 9];
/** 몇 묶음(m)을 묻는 카드의 범위: 묶음 수 2–5, 오답은 1–9까지 */
const MULTIPLES: [number, number] = [1, 9];

function eqChoices(a: number, b: number, count: number, rng: Rng): Array<{ a: number; b: number }> {
  const wrong = [
    { a: a - 1, b },
    { a: a + 1, b },
    { a, b: b - 1 },
    { a, b: b + 1 },
  ].filter((e) => e.a >= 0 && e.b >= 0 && e.a + e.b >= FULL[0] && e.a + e.b <= FULL[1]);
  if (wrong.length < count - 1) {
    throw new ContentError('eqChoices', `${a}+${b}의 식 오답 ${count - 1}개를 만들 수 없음`);
  }
  return rng.shuffle([{ a, b }, ...rng.shuffle(wrong).slice(0, count - 1)]);
}

/**
 * 빼기 식 카드: 정답 a − b, "a + b" 카드 1장(기호만 다른 식), 나머지는 한 칸만 다른 뺄셈.
 * 0을 빼지 않고(b ≥ 1) 차는 1 이상, a는 30 이하다. count는 정답 포함 카드 수(2 이상).
 */
export function subEqChoices(a: number, b: number, count: number, rng: Rng): Array<{ a: number; b: number; op: '+' | '-' }> {
  const wrong = [
    { a: a - 1, b },
    { a: a + 1, b },
    { a, b: b - 1 },
    { a, b: b + 1 },
  ].filter((e) => e.b >= 1 && e.a - e.b >= 1 && e.a <= FULL[1]);
  if (count < 2 || wrong.length < count - 2) {
    throw new ContentError('eqChoices', `${a}-${b}의 식 오답 ${count - 1}개(+ 카드 포함)를 만들 수 없음`);
  }
  const minus = rng.shuffle(wrong).slice(0, count - 2).map((e) => ({ ...e, op: '-' as const }));
  return rng.shuffle([{ a, b, op: '-' as const }, { a, b, op: '+' as const }, ...minus]);
}

/** 곱셈 식 카드 인수의 범위(4권 5단계): 카드에는 한 자리 수 곱셈(2..9)만 나온다. */
const FACTORS: [number, number] = [2, 9];

/**
 * 곱하기 식 카드(4권 5단계): 정답 "a × b", 나머지는 수 하나가 1 다른 곱셈. 인수는 2..9, 곱은 30 이하, 모두 op 'x'다.
 * 곱이 같은 "b × a"는 내지 않는다(수 하나가 1 다른 후보에는 애초에 들지 않지만 거른다). count는 정답 포함 카드 수.
 */
export function timesEqChoices(a: number, b: number, count: number, rng: Rng): Array<{ a: number; b: number; op: 'x' }> {
  const wrong = [
    { a: a - 1, b },
    { a: a + 1, b },
    { a, b: b - 1 },
    { a, b: b + 1 },
  ].filter((e) => e.a >= FACTORS[0] && e.a <= FACTORS[1] && e.b >= FACTORS[0] && e.b <= FACTORS[1] && e.a * e.b <= MAX_PRODUCT && !(e.a === b && e.b === a));
  if (wrong.length < count - 1) {
    throw new ContentError('eqChoices', `${a}x${b}의 식 오답 ${count - 1}개를 만들 수 없음`);
  }
  return rng.shuffle([{ a, b }, ...rng.shuffle(wrong).slice(0, count - 1)]).map((e) => ({ ...e, op: 'x' as const }));
}

export function buildProblem(step: StepDef, seed: ProblemSeed, rng: Rng): Problem {
  const g = step.generator;
  switch (seed.kind) {
    case 'count':
      return { ...seed, choices: makeChoices(seed.n, (g as CountGen).choices, FULL, rng) };
    case 'compare':
    case 'build':
      return seed;
    case 'fill':
      return { ...seed, choices: makeChoices(seed.answer, (g as FillGen).choices, FULL, rng) };
    case 'bundle': {
      const pc = (g as BundleGen).placeChoices;
      return {
        ...seed,
        tensChoices: makeChoices(seed.tens, pc.tens, TENS, rng),
        onesChoices: makeChoices(seed.ones, pc.ones, ONES, rng),
      };
    }
    case 'picture':
      return { ...seed, choices: makeChoices(seed.n, (g as PlaceValueGen).choices, FULL, rng) };
    case 'add': {
      const c = g as AddGen;
      const p: Problem = { ...seed, choices: makeChoices(seed.sum, c.choices, FULL, rng) };
      if (c.placeChoices !== undefined) {
        p.tensChoices = makeChoices(Math.floor(seed.sum / 10), c.placeChoices.tens, TENS, rng);
        p.onesChoices = makeChoices(seed.sum % 10, c.placeChoices.ones, ONES, rng);
      }
      return p;
    }
    case 'sub': {
      const c = g as SubGen;
      const p: Problem = { ...seed, choices: makeChoices(seed.diff, c.choices, FULL, rng) };
      if (c.placeChoices !== undefined) {
        p.tensChoices = makeChoices(Math.floor(seed.diff / 10), c.placeChoices.tens, TENS, rng);
        p.onesChoices = makeChoices(seed.diff % 10, c.placeChoices.ones, ONES, rng);
      }
      return p;
    }
    case 'groups': {
      const c = g as GroupsGen;
      // choicesUnit 'k': 오답을 한 묶음(k)씩 떨어진 뛰어 세기 수로 만든다(5씩 4묶음의 20 → 15·25·30).
      // 뛰어 세기 카드에는 0이 없다: 범위는 [k, 30](가장 작은 카드는 한 묶음 k). m ≥ 2라 정답 −k ≥ k, 정답 +k ≤ 30이 늘 있어 오답 2개를 만들 수 있다.
      const unit = c.choicesUnit === 'k' ? seed.k : 1;
      const spec = { count: c.choices.count, distractors: c.choices.distractors.map((d) => d * unit) };
      const range: [number, number] = c.answer === 'm' ? MULTIPLES : c.choicesUnit === 'k' ? [seed.k, MAX_PRODUCT] : FULL;
      return { ...seed, choices: makeChoices(seed.answer, spec, range, rng) };
    }
    case 'equation': {
      const c = g as EquationGen;
      return {
        ...seed,
        eqChoices:
          seed.op === '-'
            ? subEqChoices(seed.a, seed.b, c.eqChoices.count, rng)
            : seed.op === 'x'
              ? timesEqChoices(seed.a, seed.b, c.eqChoices.count, rng)
              : eqChoices(seed.a, seed.b, c.eqChoices.count, rng),
        choices: makeChoices(seed.sum, c.choices, FULL, rng),
      };
    }
  }
}

/** 비율로 kind를 정하는 활동: [비율 필드가 가리키는 kind, 나머지 kind, 비율] */
function kindRate(step: StepDef): { rare: Problem['kind']; common: Problem['kind']; rate: number } | undefined {
  if (step.activity === 'count-objects') {
    const c = step.generator as CountGen;
    return { rare: 'compare', common: 'count', rate: c.compareRate ?? 0 };
  }
  if (step.activity === 'place-value-build') {
    return { rare: 'picture', common: 'build', rate: (step.generator as PlaceValueGen).pictureRate };
  }
  return undefined;
}

export function createGenerator(step: StepDef, rng: Rng): Generator {
  const space = enumerateSpace(step.activity, step.generator);
  if (space.length === 0) throw new ContentError(`${step.id}.generator`, '문제 공간이 비어 있음');
  const window = Math.min((step.generator as { noRepeatLast: number }).noRepeatLast, space.length - 1);
  const rate = kindRate(step);
  const keys = new Map<ProblemSeed, string>(space.map((s) => [s, problemKey(s)]));
  const recent: string[] = [];

  return {
    next(): Problem {
      const free = space.filter((s) => !recent.includes(keys.get(s) as string));
      let pool = free;
      if (rate !== undefined) {
        const want = rng.next() < rate.rate ? rate.rare : rate.common;
        const ofKind = free.filter((s) => s.kind === want);
        if (ofKind.length > 0) pool = ofKind;
      }
      const seed = rng.pick(pool);
      recent.push(keys.get(seed) as string);
      while (recent.length > window) recent.shift();
      return buildProblem(step, seed, rng);
    },
  };
}
