// 목소리 문장 목록 (LLD L12). 앱이 말할 수 있는 문장을 전부 모은다.
// 목소리 클립은 말하는 문장 전체를 speechKey로 찾으므로, 이 목록이 만들어 둘 클립의 완전한 명세다.
import type { ContentDoc, StepDef } from '../content/types.js';
import { activities } from './activities/index.js';
import { MAT_CAPACITY } from './activities/placeValueBuild.js';
import { GROUP_WORDS } from './activities/plateCore.js';
import { buildProblem, enumerateSpace, type EquationGen } from './generators/index.js';
import { readNumber } from './korean.js';
import { renderLine } from './lines.js';
import type { StepId } from './problem.js';
import { createRng } from './rng.js';

/** 앞뒤 공백 제거, 연속 공백 → 한 칸. 클립 찾기와 목록의 유일한 키. */
export function speechKey(speech: string): string {
  return speech.trim().replace(/\s+/g, ' ');
}

/**
 * 활동이 같이 셀 수 있는 가장 큰 수. place-value-build의 만들기는 아이가 매트를 넘치게 채운 채 "다 했어요"를 누를 수 있고
 * 그 도움은 놓인 것을 모두 센다: 막대 칸 3 × 10 + 낱개 칸 19 = 49. (목표 n은 30 이하지만 센 수는 아이가 만든 매트의 수다.)
 * 다른 활동은 이보다 작게만 센다(K17 시험이 무작위 진행으로 확인).
 */
export const MAX_COUNT = MAT_CAPACITY;

/** 세는 말 낱말: 하나 … 마흔아홉(고유어, 1..MAX_COUNT). */
export const COUNT_WORDS: readonly string[] = Array.from({ length: MAX_COUNT }, (_, i) => readNumber(i + 1, 'native'));
const COUNT_WORD_SET: ReadonlySet<string> = new Set(COUNT_WORDS);

/** 묶음 세기 낱말(4권): 접시를 하나씩 강조하며 "한 묶음, 두 묶음…" 센다. 정의는 plateCore(활동이 쓰므로 순환을 피한다). */
export { GROUP_WORDS };
const GROUP_WORD_SET: ReadonlySet<string> = new Set(GROUP_WORDS);
/** 접시를 세는 도움이 있는 활동(같은 수씩 묶기·몇씩 몇 묶음)만 GROUP_WORDS를 쓴다. */
const GROUP_COUNT_ACTIVITIES: ReadonlySet<string> = new Set(['make-groups', 'build-groups']);
/** 묶음 낱말을 쓰는 단계: 위 활동과, 곱하기 그림을 식으로(to-equation op 'x', 4권 5단계: 틀린 묶음 수의 도움이 접시를 "한 묶음…"으로 센다, M8.1 §1.3). 2·3권 4단계는 아니다. */
const countsGroups = (step: StepDef): boolean => GROUP_COUNT_ACTIVITIES.has(step.activity) || (step.activity === 'to-equation' && (step.generator as EquationGen).op === 'x');

export interface ManifestEntry {
  key: string;
  kind: 'sentence' | 'word';
  steps: StepId[];
}
export interface VoiceManifest {
  contentVersion: string;
  entries: ManifestEntry[];
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function stepKeys(step: StepDef, voiceIndex: Record<string, string>): Set<string> {
  const def = activities[step.activity];
  if (def === undefined) throw new Error(`buildManifest: 등록되지 않은 활동: ${step.activity} (${step.id})`);
  const rng = createRng(0);
  const explains = step.mastery.parentConfirm ? [false, true] : [false];
  const keys = new Set<string>();
  for (const seed of enumerateSpace(step.activity, step.generator)) {
    const problem = buildProblem(step, seed, rng);
    for (const explain of explains) {
      for (const { line, vars } of def.lineVars(problem, { explain })) {
        const frags = step.lines[line];
        if (frags === undefined) throw new Error(`buildManifest: ${step.id}에 ${line} 줄이 없다`);
        const key = speechKey(renderLine(frags, vars, voiceIndex).speech);
        if (key !== '') keys.add(key);
      }
    }
  }
  return keys;
}

/** 모든 단계 × 문제 공간 × lineVars를 렌더링해 문장 목록을 만든다. 오류는 삼키지 않는다. */
export function buildManifest(content: ContentDoc): VoiceManifest {
  const stepsByKey = new Map<string, Set<StepId>>();
  const add = (key: string, id: StepId): void => {
    const set = stepsByKey.get(key) ?? new Set<StepId>();
    set.add(id);
    stepsByKey.set(key, set);
  };
  for (const step of content.books.flatMap((b) => b.steps)) {
    for (const key of stepKeys(step, content.voiceIndex)) add(key, step.id);
    // 같이 세기(countTogether)는 모든 활동의 도움 흐름에 있다.
    for (const word of COUNT_WORDS) add(word, step.id);
    if (countsGroups(step)) for (const word of GROUP_WORDS) add(word, step.id);
  }
  const entries = [...stepsByKey.entries()]
    .sort(([a], [b]) => byCodeUnit(a, b))
    .map(([key, ids]): ManifestEntry => ({ key, kind: COUNT_WORD_SET.has(key) || GROUP_WORD_SET.has(key) ? 'word' : 'sentence', steps: [...ids].sort(byCodeUnit) }));
  return { contentVersion: content.version, entries };
}
