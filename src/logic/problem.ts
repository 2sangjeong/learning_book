export type StepId = string; // "math.b2.s2"
export type ActivityType =
  | 'count-objects'
  | 'ten-frame-fill'
  | 'bundle-ten'
  | 'place-value-build'
  | 'combine'
  | 'ten-frame-add'
  | 'cross-ten'
  | 'to-equation'
  | 'take-away'
  | 'ten-frame-take'
  | 'break-ten';

export const TAP_SUPPORTED: ReadonlySet<ActivityType> = new Set<ActivityType>(['count-objects']);

export type Problem =
  | { kind: 'count'; n: number; choices: number[] }
  | { kind: 'compare'; left: number; right: number }
  | { kind: 'fill'; a: number; answer: number; choices: number[] }
  | { kind: 'bundle'; n: number; tens: number; ones: number; tensChoices: number[]; onesChoices: number[] }
  | { kind: 'build'; n: number }
  | { kind: 'picture'; n: number; choices: number[] }
  | {
      kind: 'add';
      a: number;
      b: number;
      sum: number;
      choices: number[];
      tensChoices?: number[];
      onesChoices?: number[];
    }
  | { kind: 'sub'; a: number; b: number; diff: number; choices: number[]; tensChoices?: number[]; onesChoices?: number[] }
  | {
      kind: 'equation';
      /** 없으면 덧셈(1·2권). '-'면 a − b. */
      op?: '-';
      a: number;
      b: number;
      /** 식의 값: op가 '-'면 차(a − b). 1·2권 기록이 모두 sum을 써서 이름을 바꾸지 않는다. */
      sum: number;
      eqChoices: Array<{ a: number; b: number; op?: '+' | '-' }>;
      choices: number[];
    };

export type Answer =
  | number
  | 'left'
  | 'right'
  | { tens: number; ones: number }
  | { a: number; b: number; op?: '+' | '-' }
  | { built: { rods: number; ones: number } };

/** 받아내림이 필요한가: 일의 자리가 모자란다(a % 10 < b). 10 − b도 참이다. */
export const borrows = (a: number, b: number): boolean => a % 10 < b;

export type SubProblem = Extract<Problem, { kind: 'sub' }>;

/** "count:7" "compare:3,7" "fill:3" "bundle:23" "build:23" "picture:23" "add:8+5" "sub:23-5" "equation:17+8" "equation:23-5" */
export function problemKey(p: { kind: Problem['kind'] } & Record<string, unknown>): string {
  switch (p.kind) {
    case 'count':
    case 'bundle':
    case 'build':
    case 'picture':
      return `${p.kind}:${String(p.n)}`;
    case 'compare':
      return `compare:${String(p.left)},${String(p.right)}`;
    case 'fill':
      return `fill:${String(p.a)}`;
    case 'add':
      return `add:${String(p.a)}+${String(p.b)}`;
    case 'sub':
      return `sub:${String(p.a)}-${String(p.b)}`;
    case 'equation':
      return `equation:${String(p.a)}${p['op'] === '-' ? '-' : '+'}${String(p.b)}`;
  }
}

function isPlaces(a: Answer): a is { tens: number; ones: number } {
  return typeof a === 'object' && 'tens' in a;
}
function isEquation(a: Answer): a is { a: number; b: number; op?: '+' | '-' } {
  return typeof a === 'object' && 'a' in a;
}
function isBuilt(a: Answer): a is { built: { rods: number; ones: number } } {
  return typeof a === 'object' && 'built' in a;
}

export function judgeAnswer(p: Problem, ans: Answer): boolean {
  switch (p.kind) {
    case 'count':
    case 'picture':
      return ans === p.n;
    case 'fill':
      return ans === p.answer;
    case 'compare':
      return ans === (p.left > p.right ? 'left' : 'right');
    case 'bundle':
      return isPlaces(ans) && ans.tens === p.tens && ans.ones === p.ones;
    case 'build':
      return isBuilt(ans) && ans.built.rods * 10 + ans.built.ones === p.n && ans.built.ones <= 9;
    case 'add':
      if (isPlaces(ans)) {
        return p.tensChoices !== undefined && ans.tens === Math.floor(p.sum / 10) && ans.ones === p.sum % 10;
      }
      return ans === p.sum;
    case 'sub':
      if (isPlaces(ans)) {
        return p.tensChoices !== undefined && ans.tens === Math.floor(p.diff / 10) && ans.ones === p.diff % 10;
      }
      return ans === p.diff;
    case 'equation':
      if (isEquation(ans)) return ans.a === p.a && ans.b === p.b && (ans.op ?? '+') === (p.op === '-' ? '-' : '+');
      return ans === p.sum;
  }
}
