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
  | 'break-ten'
  | 'make-groups'
  | 'skip-count'
  | 'build-groups'
  | 'times-of';

export const TAP_SUPPORTED: ReadonlySet<ActivityType> = new Set<ActivityType>(['count-objects']);

/** 4권 곱하기의 곱 상한(설계 §2): 접시 문제의 n = k·m, 곱하기 식의 a·b, 곱셈 식 카드의 곱이 모두 이 값 이하다. */
export const MAX_PRODUCT = 30;

/** 식 카드·답의 연산: 덧셈(없으면 '+'), 뺄셈, 곱셈('x'). */
export type EquationOp = '+' | '-' | 'x';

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
  /** 4권(곱하기 산): k개씩 m묶음, n = k·m. answer는 활동이 묻는 값(m 또는 n). */
  | { kind: 'groups'; k: number; m: number; n: number; answer: number; choices: number[] }
  | {
      kind: 'equation';
      /** 없으면 덧셈(1·2권). '-'면 a − b, 'x'(4권 5단계)면 a × b(a씩 b묶음). 코드의 값은 ASCII 'x'다. */
      op?: '-' | 'x';
      a: number;
      b: number;
      /** 식의 값: op가 '-'면 차(a − b), 'x'면 곱(a × b). 1·2권 기록이 모두 sum을 써서 이름을 바꾸지 않는다. */
      sum: number;
      /** 식 카드. op 'x'(4권 5단계)는 식 카드 대신 두 줄 카드(eachChoices·groupChoices)로 묻으므로 빈 배열이다. */
      eqChoices: Array<{ a: number; b: number; op?: EquationOp }>;
      /** op 'x'만: "□개씩" 줄의 카드(생성 규칙 a 범위의 정수 전부, 오름차순). 답 { a: 고른 수, b, op: 'x' }의 a다. */
      eachChoices?: number[];
      /** op 'x'만: "□묶음" 줄의 카드(생성 규칙 b 범위의 정수 전부, 오름차순). */
      groupChoices?: number[];
      choices: number[];
    };

export type Answer =
  | number
  | 'left'
  | 'right'
  | { tens: number; ones: number }
  | { a: number; b: number; op?: EquationOp }
  | { built: { rods: number; ones: number } }
  /** 몇씩 몇 묶음의 "다 했어요": 블록이 든 접시의 블록 수 목록 */
  | { plates: number[] };

/** 받아내림이 필요한가: 일의 자리가 모자란다(a % 10 < b). 10 − b도 참이다. */
export const borrows = (a: number, b: number): boolean => a % 10 < b;

export type SubProblem = Extract<Problem, { kind: 'sub' }>;
export type GroupsProblem = Extract<Problem, { kind: 'groups' }>;

/** "count:7" "compare:3,7" "fill:3" "bundle:23" "build:23" "picture:23" "add:8+5" "sub:23-5" "equation:17+8" "equation:23-5" "equation:4x3" "groups:4x3" */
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
    case 'groups':
      return `groups:${String(p.k)}x${String(p.m)}`;
    case 'equation':
      return `equation:${String(p.a)}${p['op'] === '-' ? '-' : p['op'] === 'x' ? 'x' : '+'}${String(p.b)}`;
  }
}

function isPlaces(a: Answer): a is { tens: number; ones: number } {
  return typeof a === 'object' && 'tens' in a;
}
function isEquation(a: Answer): a is { a: number; b: number; op?: EquationOp } {
  return typeof a === 'object' && 'a' in a;
}
function isBuilt(a: Answer): a is { built: { rods: number; ones: number } } {
  return typeof a === 'object' && 'built' in a;
}

function isPlates(a: Answer): a is { plates: number[] } {
  return typeof a === 'object' && 'plates' in a;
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
    case 'groups':
      if (isPlates(ans)) return ans.plates.length === p.m && ans.plates.every((c) => c === p.k);
      return ans === p.answer;
    case 'equation':
      if (isEquation(ans)) return ans.a === p.a && ans.b === p.b && (ans.op ?? '+') === (p.op ?? '+');
      return ans === p.sum;
  }
}
