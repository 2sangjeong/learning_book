// content/math.json의 단계를 읽는다(§1.3 표의 값은 그 파일이 정본이다).
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContentFile } from '../../src/content/loader.js';
import type { StepDef } from '../../src/content/types.js';
import type {
  AddGen,
  BundleGen,
  CountGen,
  EquationGen,
  FillGen,
  GeneratorConfig,
  GroupsGen,
  PlaceValueGen,
  SubGen,
} from '../../src/logic/generators/types.js';

type Step<G extends GeneratorConfig> = StepDef & { generator: G };

const content = loadContentFile(resolve(dirname(fileURLToPath(import.meta.url)), '../../content/math.json'));
export const ALL_STEPS: StepDef[] = content.books.flatMap((b) => b.steps);

function pick<G extends GeneratorConfig>(id: string): Step<G> {
  const s = ALL_STEPS.find((x) => x.id === id);
  if (s === undefined) throw new Error(`content/math.json에 ${id} 단계가 없다`);
  return s as Step<G>;
}

export const steps = {
  b1s1: pick<CountGen>('math.b1.s1'),
  b1s2: pick<FillGen>('math.b1.s2'),
  b1s3: pick<BundleGen>('math.b1.s3'),
  b1s4: pick<PlaceValueGen>('math.b1.s4'),
  b2s1: pick<AddGen>('math.b2.s1'),
  b2s2: pick<AddGen>('math.b2.s2'),
  b2s3: pick<AddGen>('math.b2.s3'),
  b2s4: pick<EquationGen>('math.b2.s4'),
  b3s1: pick<SubGen>('math.b3.s1'),
  b3s2: pick<SubGen>('math.b3.s2'),
  b3s3: pick<SubGen>('math.b3.s3'),
  b3s4: pick<EquationGen>('math.b3.s4'),
  // 4권(곱하기 산): 내용 JSON에 들어온 단계
  b4s1: pick<GroupsGen>('math.b4.s1'),
  b4s2: pick<GroupsGen>('math.b4.s2'),
  b4s3: pick<GroupsGen>('math.b4.s3'),
  b4s4: pick<GroupsGen>('math.b4.s4'),
  b4s5: pick<EquationGen>('math.b4.s5'),
};

/**
 * 3권(빼기 강) 단계의 생성기 값(M7 계획 §1.1)을 내용 JSON 없이 담은 인라인 단계. 3권 단계가 content/math.json에 들어오기 전에도
 * 생성기·K5 오라클을 돌릴 수 있게 한다. lines·mastery는 생성기에 쓰이지 않아 최소로만 채운다.
 */
const inline = (id: string, activity: StepDef['activity'], generator: GeneratorConfig): StepDef => ({
  id,
  title: id,
  activity,
  mastery: { requiredCleanSolves: 3, parentConfirm: false },
  generator,
  lines: {},
});
const near = { count: 3, distractors: [-2, -1, 1, 2] };
const nearTight = { count: 3, distractors: [-1, 1, 2] };

export const b3Inline = {
  s1: inline('math.b3.s1', 'take-away', { a: [5, 29], b: [1, 9], diff: [1, 29], noBorrow: true, noRepeatLast: 5, choices: near } satisfies SubGen),
  s2: inline('math.b3.s2', 'ten-frame-take', { a: [10, 10], b: [1, 9], diff: [1, 9], noRepeatLast: 3, choices: near } satisfies SubGen),
  s3: inline('math.b3.s3', 'break-ten', {
    a: [11, 30],
    b: [2, 9],
    diff: [1, 28],
    mustBorrow: true,
    noRepeatLast: 5,
    choices: nearTight,
    placeChoices: { tens: nearTight, ones: nearTight },
  } satisfies SubGen),
  s4: inline('math.b3.s4', 'to-equation', {
    op: '-',
    a: [11, 30],
    b: [1, 9],
    sum: [1, 29],
    noRepeatLast: 5,
    eqChoices: { count: 3 },
    choices: near,
  } satisfies EquationGen),
};

/**
 * 4권(곱하기 산) 단계의 생성기 값(M8 계획 §1.1)을 내용 JSON 없이 담은 인라인 단계. k5 시험은 내용 JSON에 같은 id가 있으면 그쪽을 쓴다.
 * (1·4단계는 steps.b4s1·b4s4가 내용 JSON의 것이다. 생성기 값이 인라인과 같은지는 generators 시험이 지킨다.)
 * 5단계(그림을 식으로, op 'x')는 인라인 없이 내용 JSON의 것을 쓴다(steps.b4s5).
 */
export const b4Inline = {
  s1: inline('math.b4.s1', 'make-groups', { k: [2, 5], m: [2, 5], n: [4, 20], answer: 'm', noRepeatLast: 5, choices: nearTight } satisfies GroupsGen),
  s2: inline('math.b4.s2', 'skip-count', {
    k: [2, 10],
    kIn: [2, 5, 10],
    m: [2, 5],
    n: [4, 30],
    answer: 'n',
    choicesUnit: 'k',
    noRepeatLast: 3,
    choices: near, // 검토 결정 M8-2: n = 30(10씩 3묶음)에도 오답 10·20이 나오게 -2도 쓴다
  } satisfies GroupsGen),
  s3: inline('math.b4.s3', 'build-groups', { k: [2, 5], m: [2, 5], n: [4, 25], answer: 'n', noRepeatLast: 5, choices: near } satisfies GroupsGen),
  s4: inline('math.b4.s4', 'times-of', { k: [2, 5], m: [2, 5], n: [4, 20], answer: 'm', noRepeatLast: 5, choices: nearTight } satisfies GroupsGen),
};
