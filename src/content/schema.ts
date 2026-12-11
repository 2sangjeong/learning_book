// 내용 JSON의 JSON Schema(2020-12). 생성기 모양은 src/logic/generators/types.ts와 같게 유지한다.
import type { ActivityType } from '../logic/problem.js';

/** activity별 자리표시자 변수(말풍선 {name}에 쓸 수 있는 이름). */
export const ACTIVITY_VARS: Record<ActivityType, readonly string[]> = {
  'count-objects': ['n', 'left', 'right', 'k'],
  'ten-frame-fill': ['a', 'answer'],
  'bundle-ten': ['n', 'tens', 'ones'],
  'place-value-build': ['n', 'tens', 'ones'],
  combine: ['a', 'b', 'sum', 'k'],
  'ten-frame-add': ['a', 'b', 'sum', 'fill', 'rest'],
  'cross-ten': ['a', 'b', 'sum', 'tens', 'ones'],
  'to-equation': ['a', 'b', 'sum', 'r3', 'r4', 'r5'],
  'take-away': ['a', 'b', 'diff', 'k'],
  'ten-frame-take': ['a', 'b', 'diff', 'k'],
  'break-ten': ['a', 'b', 'diff', 'tens', 'ones', 'k'],
  'make-groups': ['k', 'm', 'n'],
  'skip-count': ['k', 'm', 'n', 'count'],
  'build-groups': ['k', 'm', 'n', 'r3', 'r4', 'r5'],
  'times-of': ['k', 'm', 'n'],
};

/** activity별 필수 lines 키. 모든 단계에 help가 더해진다. */
export const REQUIRED_LINES: Record<ActivityType, readonly string[]> = {
  'count-objects': ['intro', 'countTick', 'ask', 'introCompare', 'askCompare', 'help'],
  'ten-frame-fill': ['intro', 'ask', 'equation', 'help'],
  'bundle-ten': ['intro', 'askParts', 'explain', 'equation', 'help'],
  'place-value-build': ['introBuild', 'tooManyOnes', 'introPicture', 'ask', 'help'],
  combine: ['intro', 'countTick', 'ask', 'equation', 'help'],
  'ten-frame-add': ['intro', 'ask', 'equation', 'help'],
  'cross-ten': ['intro', 'keepGoing', 'askParts', 'explain', 'equation', 'help'],
  'to-equation': ['introPicture', 'askEquation', 'ask', 'equation', 'help'],
  'take-away': ['intro', 'countTick', 'ask', 'equation', 'help'],
  'ten-frame-take': ['intro', 'countTick', 'ask', 'equation', 'help'],
  'break-ten': ['intro', 'countTick', 'needUnbundle', 'askParts', 'explain', 'equation', 'help'],
  'make-groups': ['intro', 'ask', 'equation', 'help'],
  'skip-count': ['intro', 'countTick', 'ask', 'equation', 'help'],
  'build-groups': ['intro', 'explain', 'ask', 'equation', 'help'],
  'times-of': ['intro', 'fillPlates', 'ask', 'equation', 'help'],
};

export const ACTIVITIES = Object.keys(ACTIVITY_VARS) as ActivityType[];

const range = {
  type: 'array',
  minItems: 2,
  maxItems: 2,
  items: { type: 'integer', minimum: 0, maximum: 30 },
};
const choiceSpec = {
  type: 'object',
  required: ['count', 'distractors'],
  additionalProperties: false,
  properties: {
    count: { type: 'integer', minimum: 2 },
    distractors: { type: 'array', items: { type: 'integer' } },
  },
};
const placeChoices = {
  type: 'object',
  required: ['tens', 'ones'],
  additionalProperties: false,
  properties: { tens: choiceSpec, ones: choiceSpec },
};
const noRepeatLast = { type: 'integer', minimum: 0 };
const rate = { type: 'number', minimum: 0, maximum: 1 };

const generators = {
  count: {
    type: 'object',
    required: ['n', 'noRepeatLast', 'choices'],
    additionalProperties: false,
    properties: {
      n: range,
      compare: {
        type: 'object',
        required: ['left', 'right'],
        additionalProperties: false,
        properties: { left: range, right: range },
      },
      compareRate: rate,
      noRepeatLast,
      choices: choiceSpec,
    },
    dependentRequired: { compare: ['compareRate'], compareRate: ['compare'] },
  },
  fill: {
    type: 'object',
    required: ['a', 'noRepeatLast', 'choices'],
    additionalProperties: false,
    properties: { a: range, noRepeatLast, choices: choiceSpec },
  },
  bundle: {
    type: 'object',
    required: ['n', 'noRepeatLast', 'placeChoices'],
    additionalProperties: false,
    properties: { n: range, noRepeatLast, placeChoices },
  },
  placeValue: {
    type: 'object',
    required: ['n', 'pictureRate', 'noRepeatLast', 'choices'],
    additionalProperties: false,
    properties: { n: range, pictureRate: rate, noRepeatLast, choices: choiceSpec },
  },
  add: {
    type: 'object',
    required: ['a', 'b', 'sum', 'noRepeatLast', 'choices'],
    additionalProperties: false,
    properties: {
      a: range,
      b: range,
      sum: range,
      mustCrossTen: { type: 'boolean' },
      noCrossTen: { type: 'boolean' },
      noRepeatLast,
      choices: choiceSpec,
      placeChoices,
    },
    not: { type: 'object', required: ['mustCrossTen', 'noCrossTen'], properties: { mustCrossTen: { const: true }, noCrossTen: { const: true } } },
  },
  sub: {
    type: 'object',
    required: ['a', 'b', 'diff', 'noRepeatLast', 'choices'],
    additionalProperties: false,
    properties: {
      a: range,
      b: range,
      diff: range,
      mustBorrow: { type: 'boolean' },
      noBorrow: { type: 'boolean' },
      noRepeatLast,
      choices: choiceSpec,
      placeChoices,
    },
    not: { type: 'object', required: ['mustBorrow', 'noBorrow'], properties: { mustBorrow: { const: true }, noBorrow: { const: true } } },
  },
  equation: {
    type: 'object',
    required: ['a', 'b', 'sum', 'noRepeatLast', 'choices'],
    additionalProperties: false,
    // 식 카드(eqChoices)는 op가 'x'가 아니면 필수, 'x'(4권 5단계: "□개씩 □묶음" 두 줄 카드, M8.1 §1.3)면 없어야 한다.
    if: { type: 'object', required: ['op'], properties: { op: { const: 'x' } } },
    then: { type: 'object', properties: { eqChoices: false } },
    else: { type: 'object', required: ['eqChoices'] },
    properties: {
      op: { enum: ['-', 'x'] },
      a: range,
      b: range,
      sum: range,
      noRepeatLast,
      eqChoices: {
        type: 'object',
        required: ['count'],
        additionalProperties: false,
        properties: { count: { type: 'integer', minimum: 2 } },
      },
      choices: choiceSpec,
    },
  },
};

const groupsGenerator = {
  type: 'object',
  required: ['k', 'm', 'n', 'answer', 'noRepeatLast', 'choices'],
  additionalProperties: false,
  properties: {
    k: range,
    kIn: { type: 'array', minItems: 1, items: { type: 'integer', minimum: 1, maximum: 30 } },
    m: range,
    n: range,
    answer: { enum: ['m', 'n'] },
    choicesUnit: { const: 'k' },
    noRepeatLast,
    choices: choiceSpec,
  },
};

const fragment = {
  type: 'object',
  required: ['text', 'voice'],
  additionalProperties: false,
  properties: {
    text: { type: 'string', minLength: 1 },
    say: { type: 'string' },
    read: { enum: ['native', 'native-counter', 'sino'] },
    voice: { type: ['string', 'null'] },
    omitIfZero: { type: 'string', minLength: 1 },
  },
};

const generatorFor: Array<[ActivityType[], object, string[]]> = [
  [['count-objects'], generators.count, []],
  [['ten-frame-fill'], generators.fill, []],
  [['bundle-ten'], generators.bundle, []],
  [['place-value-build'], generators.placeValue, []],
  [['combine', 'ten-frame-add'], generators.add, []],
  [['cross-ten'], generators.add, ['placeChoices']],
  [['take-away', 'ten-frame-take'], generators.sub, []],
  [['break-ten'], generators.sub, ['placeChoices']],
  [['to-equation'], generators.equation, []],
  [['make-groups', 'skip-count', 'build-groups', 'times-of'], groupsGenerator, []],
];

/** to-equation의 op가 'x'(4권 5단계)이면 lines에 readTimes("넷씩 세 묶음, 사의 세 배, 사 곱하기 삼")가 필수다. */
const timesNeedsReadTimes = {
  if: { type: 'object', required: ['activity', 'generator'], properties: { activity: { const: 'to-equation' }, generator: { type: 'object', required: ['op'], properties: { op: { const: 'x' } } } } },
  then: { properties: { lines: { type: 'object', required: ['readTimes'] } } },
};

/** activity별 if/then: generator 모양과 필수 lines 키를 고른다. */
const perActivity = [...generatorFor.flatMap(([acts, gen, extraRequired]) =>
  acts.map((activity) => ({
    if: { type: 'object', required: ['activity'], properties: { activity: { const: activity } } },
    then: {
      properties: {
        generator: extraRequired.length > 0 ? { ...gen, required: [...(gen as { required: string[] }).required, ...extraRequired] } : gen,
        lines: { type: 'object', required: [...REQUIRED_LINES[activity]] },
      },
    },
  })),
), timesNeedsReadTimes];

export const contentSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object',
  required: ['subject', 'version', 'voiceIndex', 'books'],
  additionalProperties: false,
  properties: {
    subject: { const: 'math' },
    version: { type: 'string', minLength: 1 },
    voiceIndex: { type: 'object', additionalProperties: { type: 'string' } },
    books: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['id', 'title', 'icon', 'available', 'steps'],
        additionalProperties: false,
        properties: {
          id: { type: 'string', pattern: '^math\\.b[0-9]+$' },
          title: { type: 'string', minLength: 1 },
          icon: { type: 'string', minLength: 1 },
          available: { type: 'boolean' },
          sculpture: { type: 'string' },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'title', 'activity', 'mastery', 'generator', 'lines'],
              additionalProperties: false,
              properties: {
                id: { type: 'string', pattern: '^math\\.b[0-9]+\\.s[0-9]+$' },
                title: { type: 'string', minLength: 1 },
                activity: { enum: ACTIVITIES },
                mastery: {
                  type: 'object',
                  required: ['requiredCleanSolves', 'parentConfirm'],
                  additionalProperties: false,
                  properties: {
                    requiredCleanSolves: { type: 'integer', minimum: 1, maximum: 10 },
                    parentConfirm: { type: 'boolean' },
                  },
                },
                generator: { type: 'object' },
                lines: {
                  type: 'object',
                  additionalProperties: { type: 'array', minItems: 1, items: fragment },
                },
              },
              allOf: perActivity,
            },
          },
        },
      },
    },
  },
};
