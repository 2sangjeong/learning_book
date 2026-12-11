import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { activities } from '../logic/activities/index.js';
import { buildProblem, enumerateSpace } from '../logic/generators/index.js';
import { renderLine, type LineFragment } from '../logic/lines.js';
import { createRng } from '../logic/rng.js';
import { problemKey, type Problem } from '../logic/problem.js';
import { GROUP_WORDS } from '../logic/activities/plateCore.js';
import { ContentError } from './errors.js';
import { ACTIVITY_VARS, contentSchema } from './schema.js';
import type { ContentDoc, StepDef } from './types.js';

// strictRequired는 끈다: activity별 then 안의 required는 상위 properties를 볼 수 없다.
const ajv = new Ajv2020({ strict: true, strictRequired: false });
const validateSchema = ajv.compile(contentSchema);
const PLACEHOLDER = /^\{([^{}]+)\}$/;

/** "/books/0/steps/1/generator/a/1" → "books[0].steps[1].generator.a[1]" */
function toPath(pointer: string, extra?: string): string {
  const segs = pointer.split('/').slice(1);
  if (extra !== undefined) segs.push(extra);
  return segs.reduce((acc, s) => (/^\d+$/.test(s) ? `${acc}[${s}]` : acc === '' ? s : `${acc}.${s}`), '');
}

function schemaCheck(json: unknown): void {
  if (validateSchema(json)) return;
  const errs = validateSchema.errors ?? [];
  const e = errs.find((x) => x.keyword !== 'if') ?? (errs[0] as NonNullable<typeof errs>[number]);
  const p = e.params as { missingProperty?: string; additionalProperty?: string };
  const path = toPath(e.instancePath, p.missingProperty ?? p.additionalProperty);
  throw new ContentError(path === '' ? '(root)' : path, `스키마 위반: ${e.message ?? e.keyword}`);
}

/** generator 안의 [min,max] 쌍은 min ≤ max여야 한다(JSON Schema로 표현할 수 없다). */
function checkRanges(value: unknown, path: string): void {
  if (Array.isArray(value)) {
    if (value.length === 2 && value.every((x) => typeof x === 'number') && (value[0] as number) > (value[1] as number)) {
      throw new ContentError(path, `범위의 최솟값이 최댓값보다 큼: [${value.join(', ')}]`);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) checkRanges(v, `${path}.${k}`);
  }
}

function checkLines(step: StepDef, path: string): void {
  const vars = ACTIVITY_VARS[step.activity];
  const sample = Object.fromEntries(vars.map((v) => [v, 1]));
  for (const [key, frags] of Object.entries(step.lines)) {
    frags.forEach((f: LineFragment, i) => {
      const at = `${path}.lines.${key}[${i}]`;
      if (f.omitIfZero !== undefined && !vars.includes(f.omitIfZero)) {
        throw new ContentError(`${at}.omitIfZero`, `모르는 변수 ${f.omitIfZero} (쓸 수 있는 변수: ${vars.join(', ')})`);
      }
      const name = PLACEHOLDER.exec(f.text)?.[1];
      if (name !== undefined) {
        if (!vars.includes(name)) throw new ContentError(`${at}.text`, `모르는 자리표시자 {${name}} (쓸 수 있는 변수: ${vars.join(', ')})`);
        if (f.read === undefined) throw new ContentError(`${at}.read`, `숫자 조각에 read가 없음: ${f.text}`);
      } else if (/[{}]/.test(f.text)) {
        throw new ContentError(`${at}.text`, `자리표시자 모양이 잘못됨: ${f.text}`);
      }
    });
    try {
      renderLine(frags, sample);
      for (const gate of new Set(frags.flatMap((f) => (f.omitIfZero === undefined ? [] : [f.omitIfZero])))) renderLine(frags, { ...sample, [gate]: 0 }); // 0일 때 줄어든 문장도 읽을 수 있어야 한다
    } catch (e) {
      throw new ContentError(`${path}.lines.${key}`, e instanceof Error ? e.message : String(e));
    }
  }
}

/** to-equation op 'x'(4권 5단계): 접시 읽기 낱말(GROUP_WORDS)이 b개까지만 있고, 두 수 카드는 2 이상이다. */
function checkTimesRanges(step: StepDef, path: string): void {
  if (step.activity !== 'to-equation') return;
  const gen = step.generator as { op?: string; a?: [number, number]; b?: [number, number] };
  if (gen.op !== 'x') return;
  for (const field of ['a', 'b'] as const) {
    const r = gen[field];
    if (r !== undefined && r[0] < 2) throw new ContentError(`${path}.generator.${field}`, `곱하기 ${field} 범위의 최솟값은 2 이상이어야 함: [${r.join(', ')}]`);
  }
  if (gen.b !== undefined && gen.b[1] > GROUP_WORDS.length) {
    throw new ContentError(`${path}.generator.b`, `곱하기 b 범위의 최댓값은 ${GROUP_WORDS.length} 이하여야 함(접시 읽기 낱말 수): [${gen.b.join(', ')}]`);
  }
}

function checkGenerator(step: StepDef, path: string): void {
  checkRanges(step.generator, `${path}.generator`);
  checkTimesRanges(step, path);
  const space = enumerateSpace(step.activity, step.generator);
  if (space.length === 0) throw new ContentError(`${path}.generator`, '문제 공간이 비어 있음');
  const rng = createRng(1);
  const activity = activities[step.activity];
  for (const seed of space) {
    let problem: Problem;
    try {
      problem = buildProblem(step, seed, rng);
    } catch (e) {
      if (!(e instanceof ContentError)) throw e;
      const field = e.path === 'eqChoices' ? 'eqChoices' : step.activity === 'bundle-ten' || step.activity === 'break-ten' ? 'placeChoices' : 'choices';
      throw new ContentError(`${path}.generator.${field}`, `${problemKey(seed)}: ${e.reason}`);
    }
    // 활동이 실제로 그 문제를 시작할 수 있어야 한다(범위 밖 문제는 화면에서 멈추므로 내용 검사에서 막는다).
    if (activity === undefined) continue;
    for (const interaction of activity.supportsTap ? (['drag', 'tap'] as const) : (['drag'] as const)) {
      try {
        activity.init(problem, { interaction });
      } catch (e) {
        throw new ContentError(`${path}.generator`, `${problemKey(seed)}: 활동이 시작하지 못함(${interaction}): ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
}

/** 1단계 스키마 → 2단계 의미 검사. 첫 오류에서 ContentError. */
export function validateContent(json: unknown): ContentDoc {
  schemaCheck(json);
  const doc = json as ContentDoc;
  const seen = new Set<string>();
  doc.books.forEach((book, bi) => {
    book.steps.forEach((step, si) => {
      const path = `books[${bi}].steps[${si}]`;
      if (!step.id.startsWith(`${book.id}.`)) throw new ContentError(`${path}.id`, `단계 id가 권 id(${book.id})로 시작하지 않음: ${step.id}`);
      if (seen.has(step.id)) throw new ContentError(`${path}.id`, `단계 id 중복: ${step.id}`);
      seen.add(step.id);
      checkLines(step, path);
      checkGenerator(step, path);
    });
  });
  return doc;
}

/** 서버 전용(node:fs). 읽기·JSON 파싱 실패도 ContentError로 돌려준다. */
export function loadContentFile(path: string): ContentDoc {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    throw new ContentError(path, `내용 파일을 읽을 수 없음: ${e instanceof Error ? e.message : String(e)}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new ContentError(path, `JSON이 아님: ${e instanceof Error ? e.message : String(e)}`);
  }
  return validateContent(json);
}
