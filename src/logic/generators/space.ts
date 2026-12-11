import { borrows, type ActivityType, type Problem } from '../problem.js';
import type { AddGen, BundleGen, CountGen, EquationGen, FillGen, GeneratorConfig, GroupsGen, PlaceValueGen, Range, SubGen } from './types.js';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type ProblemSeed = DistributiveOmit<Problem, 'choices' | 'tensChoices' | 'onesChoices' | 'eqChoices' | 'eachChoices' | 'groupChoices'>;

function* ints(r: Range): Generator<number> {
  for (let i = r[0]; i <= r[1]; i++) yield i;
}
const within = (x: number, r: Range): boolean => x >= r[0] && x <= r[1];

/** 모든 가능한 문제를 열거한다(거절 표집을 쓰지 않기 위해). 정수 범위 이중 루프 + 조건 필터. */
export function enumerateSpace(activity: ActivityType, cfg: GeneratorConfig): ProblemSeed[] {
  const out: ProblemSeed[] = [];
  switch (activity) {
    case 'count-objects': {
      const c = cfg as CountGen;
      for (const n of ints(c.n)) out.push({ kind: 'count', n });
      if (c.compare !== undefined) {
        for (const left of ints(c.compare.left))
          for (const right of ints(c.compare.right)) if (left !== right) out.push({ kind: 'compare', left, right });
      }
      break;
    }
    case 'ten-frame-fill': {
      const c = cfg as FillGen;
      for (const a of ints(c.a)) out.push({ kind: 'fill', a, answer: 10 - a });
      break;
    }
    case 'bundle-ten': {
      const c = cfg as BundleGen;
      for (const n of ints(c.n)) out.push({ kind: 'bundle', n, tens: Math.floor(n / 10), ones: n % 10 });
      break;
    }
    case 'place-value-build': {
      const c = cfg as PlaceValueGen;
      for (const n of ints(c.n)) out.push({ kind: 'build', n });
      for (const n of ints(c.n)) out.push({ kind: 'picture', n });
      break;
    }
    case 'combine':
    case 'ten-frame-add':
    case 'cross-ten': {
      const c = cfg as AddGen;
      for (const a of ints(c.a))
        for (const b of ints(c.b)) {
          const sum = a + b;
          const carry = (a % 10) + b;
          if (!within(sum, c.sum)) continue;
          if (c.mustCrossTen === true && carry < 10) continue;
          if (c.noCrossTen === true && carry > 9) continue;
          out.push({ kind: 'add', a, b, sum });
        }
      break;
    }
    case 'take-away':
    case 'ten-frame-take':
    case 'break-ten': {
      const c = cfg as SubGen;
      for (const a of ints(c.a))
        for (const b of ints(c.b)) {
          const diff = a - b;
          // 0을 빼지 않고(b ≥ 1) 차는 1 이상이다(설계 §2 비목표).
          if (b < 1 || diff < 1 || !within(diff, c.diff)) continue;
          if (c.mustBorrow === true && !borrows(a, b)) continue;
          if (c.noBorrow === true && borrows(a, b)) continue;
          out.push({ kind: 'sub', a, b, diff });
        }
      break;
    }
    case 'make-groups':
    case 'skip-count':
    case 'build-groups':
    case 'times-of': {
      const c = cfg as GroupsGen;
      for (const k of ints(c.k))
        for (const m of ints(c.m)) {
          const n = k * m;
          if (c.kIn !== undefined && !c.kIn.includes(k)) continue;
          if (within(n, c.n)) out.push({ kind: 'groups', k, m, n, answer: c.answer === 'm' ? m : n });
        }
      break;
    }
    case 'to-equation': {
      const c = cfg as EquationGen;
      for (const a of ints(c.a))
        for (const b of ints(c.b)) {
          if (c.op === '-') {
            if (b >= 1 && a - b >= 1 && within(a - b, c.sum)) out.push({ kind: 'equation', op: '-', a, b, sum: a - b });
          } else if (c.op === 'x') {
            if (within(a * b, c.sum)) out.push({ kind: 'equation', op: 'x', a, b, sum: a * b });
          } else if (within(a + b, c.sum)) out.push({ kind: 'equation', a, b, sum: a + b });
        }
      break;
    }
  }
  return out;
}
