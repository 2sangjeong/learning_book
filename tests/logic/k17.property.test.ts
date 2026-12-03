// K17: 앱이 말할 수 있는 문장 100%가 목소리 문장 목록에 있다.
// 단계마다 시드 고정 무작위 진행을 실제 reducer로 돌리고, 나온 say·showEquation 문장과 countTogether 낱말을 목록과 대조한다.
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { loadContentFile } from '../../src/content/loader.js';
import type { ContentDoc, StepDef } from '../../src/content/types.js';
import { activities } from '../../src/logic/activities/index.js';
import type { Action, ActivityDef, BaseState } from '../../src/logic/activities/contract.js';
import { buildProblem, enumerateSpace } from '../../src/logic/generators/index.js';
import { renderLine } from '../../src/logic/lines.js';
import type { Answer, Problem } from '../../src/logic/problem.js';
import { TAP_SUPPORTED } from '../../src/logic/problem.js';
import { createRng, type Rng } from '../../src/logic/rng.js';
import { buildManifest, COUNT_WORDS, speechKey } from '../../src/logic/voice.js';

const content: ContentDoc = loadContentFile(resolve(import.meta.dirname, '../../content/math.json'));
const manifestKeys = new Set(buildManifest(content).entries.map((e) => e.key));
const countWords = new Set(COUNT_WORDS);

const SESSIONS = 200;
const MAX_ACTIONS = 80;

/** 문제 종류에 맞는(맞거나 틀린) 답을 무작위로 만든다. */
function randomAnswer(p: Problem, rng: Rng): Answer {
  switch (p.kind) {
    case 'compare':
      return rng.pick(['left', 'right'] as const);
    case 'bundle':
      return { tens: rng.pick(p.tensChoices), ones: rng.pick(p.onesChoices) };
    case 'add':
      return p.tensChoices !== undefined && p.onesChoices !== undefined && rng.next() < 0.5
        ? { tens: rng.pick(p.tensChoices), ones: rng.pick(p.onesChoices) }
        : rng.pick(p.choices);
    case 'equation':
      return rng.next() < 0.5 ? rng.pick(p.eqChoices) : rng.pick(p.choices);
    case 'build':
      return { built: { rods: rng.int(0, 3), ones: rng.int(0, 12) } };
    default:
      return rng.pick(p.choices);
  }
}

function randomAction(def: ActivityDef, state: BaseState, rng: Rng, interaction: 'drag' | 'tap'): Action {
  const pieces = def.pieces(state);
  const slots = def.slots(state);
  const r = rng.next();
  if (r < 0.15) return { t: 'effectsConsumed' };
  if (r < 0.3) return { t: 'answer', value: randomAnswer(state.problem, rng) };
  if (r < 0.35) return { t: 'helpDone' };
  if (r < 0.4) return { t: 'submit' };
  if (pieces.length === 0) return { t: 'effectsConsumed' };
  const movable = pieces.filter((p) => !p.fixed);
  const piece = rng.pick(movable.length > 0 && rng.next() < 0.9 ? movable : pieces);
  if (interaction === 'tap' && rng.next() < 0.7) return { t: 'tap', pieceId: piece.id };
  if (slots.length > 0 && rng.next() < 0.8) {
    const slot = rng.pick(slots);
    return { t: 'drop', pieceId: piece.id, at: { x: slot.center.x + (rng.next() - 0.5) * 0.4, y: slot.center.y + (rng.next() - 0.5) * 0.4 } };
  }
  return { t: 'drop', pieceId: piece.id, at: { x: rng.int(-20, 40), y: rng.int(-20, 40) } };
}

function session(step: StepDef, def: ActivityDef, seed: number, onSay: (line: string, vars: Record<string, number>) => void, onWords: (w: string[]) => void): boolean {
  const rng = createRng(seed);
  const space = enumerateSpace(step.activity, step.generator);
  const problem = buildProblem(step, rng.pick(space), rng);
  const interaction = TAP_SUPPORTED.has(step.activity) && rng.next() < 0.5 ? 'tap' : 'drag';
  const explain = step.mastery.parentConfirm && rng.next() < 0.3;
  let state = def.init(problem, { interaction, explain });
  const seen = new Set<unknown>();
  const visit = (s: BaseState): void => {
    for (const e of s.effects) {
      if (seen.has(e)) continue;
      seen.add(e);
      if (e.t === 'say' || e.t === 'showEquation') onSay(e.line, e.vars);
      else if (e.t === 'countTogether') onWords(e.spoken);
    }
  };
  visit(state);
  for (let i = 0; i < MAX_ACTIONS && state.phase !== 'done'; i++) {
    state = def.reduce(state, randomAction(def, state, rng, interaction));
    visit(state);
  }
  return state.result !== null;
}

describe('K17 무작위 진행의 문장 100%가 목록에 있다', () => {
  for (const step of content.books.flatMap((b) => b.steps)) {
    test(`${step.id} (${step.activity}): ${SESSIONS}회`, () => {
      const def = activities[step.activity];
      if (def === undefined) throw new Error(step.activity);
      const missing = new Set<string>();
      const badWords = new Set<string>();
      let said = 0;
      let solved = 0;
      for (let i = 0; i < SESSIONS; i++) {
        const ok = session(
          step,
          def,
          1000 * (i + 1) + step.id.length,
          (line, vars) => {
            const frags = step.lines[line];
            if (frags === undefined) return void missing.add(`(줄 없음) ${line}`);
            const key = speechKey(renderLine(frags, vars, content.voiceIndex).speech);
            said++;
            if (key !== '' && !manifestKeys.has(key)) missing.add(key);
          },
          (words) => words.forEach((w) => countWords.has(w) || badWords.add(w)),
        );
        if (ok) solved++;
      }
      expect([...missing]).toEqual([]);
      expect([...badWords]).toEqual([]);
      expect(said).toBeGreaterThan(SESSIONS); // 정책이 실제로 말을 끌어낸다
      expect(solved).toBeGreaterThan(0); // 정책이 풀이 끝까지 가기도 한다
    });
  }
});
