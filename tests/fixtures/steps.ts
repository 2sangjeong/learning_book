// §1.3 표의 8단계 설정(T5 로더 전까지 쓰는 픽스처). 값은 계획 §1.3과 같다.
import type {
  AddGen,
  BundleGen,
  CountGen,
  EquationGen,
  FillGen,
  GeneratorConfig,
  PlaceValueGen,
} from '../../src/logic/generators/types.js';
import type { ActivityType } from '../../src/logic/problem.js';
import type { StepDef } from '../../src/content/types.js';

type Step<G extends GeneratorConfig> = StepDef & { generator: G };

function step<G extends GeneratorConfig>(
  id: string,
  title: string,
  activity: ActivityType,
  parentConfirm: boolean,
  generator: G,
): Step<G> {
  return { id, title, activity, mastery: { requiredCleanSolves: 3, parentConfirm }, generator, lines: {} };
}

const b1s1 = step<CountGen>('math.b1.s1', '하나씩 세기와 크기 비교', 'count-objects', false, {
  n: [1, 10],
  compare: { left: [1, 10], right: [1, 10] },
  compareRate: 0.3,
  noRepeatLast: 3,
  choices: { count: 3, distractors: [-2, -1, 1, 2] },
});
const b1s2 = step<FillGen>('math.b1.s2', '10 만들기', 'ten-frame-fill', false, {
  a: [1, 9],
  noRepeatLast: 3,
  choices: { count: 3, distractors: [-2, -1, 1, 2] },
});
const b1s3 = step<BundleGen>('math.b1.s3', '낱개 10개 → 10 막대', 'bundle-ten', true, {
  n: [11, 29],
  noRepeatLast: 5,
  placeChoices: { tens: { count: 3, distractors: [-1, 1, 2] }, ones: { count: 3, distractors: [-1, 1, 2] } },
});
const b1s4 = step<PlaceValueGen>('math.b1.s4', '막대와 낱개로 30까지', 'place-value-build', false, {
  n: [10, 30],
  pictureRate: 0.5,
  noRepeatLast: 5,
  choices: { count: 3, distractors: [-10, -1, 1, 10] },
});
const b2s1 = step<AddGen>('math.b2.s1', '모으기 / 이어 세기', 'combine', false, {
  a: [2, 25],
  b: [1, 5],
  sum: [3, 29],
  noCrossTen: true,
  noRepeatLast: 5,
  choices: { count: 3, distractors: [-2, -1, 1, 2] },
});
const b2s2 = step<AddGen>('math.b2.s2', '10을 만들어 더하기', 'ten-frame-add', false, {
  a: [6, 9],
  b: [2, 9],
  sum: [11, 18],
  mustCrossTen: true,
  noRepeatLast: 5,
  choices: { count: 3, distractors: [-2, -1, 1, 2] },
});
const b2s3 = step<AddGen>('math.b2.s3', '10 넘어가기', 'cross-ten', true, {
  a: [11, 22],
  b: [2, 9],
  sum: [20, 30],
  mustCrossTen: true,
  noRepeatLast: 5,
  choices: { count: 3, distractors: [-1, 1, 2] },
  placeChoices: { tens: { count: 3, distractors: [-1, 1, 2] }, ones: { count: 3, distractors: [-1, 1, 2] } },
});
const b2s4 = step<EquationGen>('math.b2.s4', '그림을 식으로', 'to-equation', false, {
  a: [5, 22],
  b: [2, 9],
  sum: [7, 30],
  noRepeatLast: 5,
  eqChoices: { count: 3 },
  choices: { count: 3, distractors: [-2, -1, 1, 2] },
});

export const steps = { b1s1, b1s2, b1s3, b1s4, b2s1, b2s2, b2s3, b2s4 };
export const ALL_STEPS: StepDef[] = [b1s1, b1s2, b1s3, b1s4, b2s1, b2s2, b2s3, b2s4];
