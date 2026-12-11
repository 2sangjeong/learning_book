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
import { MAT_CAPACITY } from '../../src/logic/activities/placeValueBuild.js';
import { skipGroupOf, type SkipCountState } from '../../src/logic/activities/skipCount.js';
import { plateOf } from '../../src/logic/activities/plateCore.js';
import { buildManifest, COUNT_WORDS, GROUP_WORDS, MAX_COUNT, speechKey } from '../../src/logic/voice.js';

const content: ContentDoc = loadContentFile(resolve(import.meta.dirname, '../../content/math.json'));
const manifestKeys = new Set(buildManifest(content).entries.map((e) => e.key));
// 같이 세기 낱말 허용 집합: 세는 말(하나…마흔아홉). 묶음 낱말(한 묶음…다섯 묶음)은 접시를 묶음으로 세는 단계(같은 수씩 묶기·몇씩 몇 묶음·그림을 식으로 ×)에서만 허용한다.
const GROUP_ACTIVITIES = new Set(['make-groups', 'build-groups']);
type StepLike = Pick<StepDef, 'activity'> & { generator?: unknown };
const countsGroups = (step: StepLike): boolean => GROUP_ACTIVITIES.has(step.activity) || (step.activity === 'to-equation' && (step.generator as { op?: string }).op === 'x');
const allowedWords = (step: StepLike): ReadonlySet<string> => new Set(countsGroups(step) ? [...COUNT_WORDS, ...GROUP_WORDS] : COUNT_WORDS);

const RIVER_ACTIVITIES = new Set(['take-away', 'ten-frame-take', 'break-ten']);
const PLATE_ACTIVITIES = new Set(['make-groups', 'times-of']);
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
      if (rng.next() >= 0.5) return rng.pick(p.choices);
      // 곱하기(4권 5단계)는 두 줄 카드에서 한 장씩(M8.1 §1.3), 나머지는 식 카드
      return p.eachChoices !== undefined && p.groupChoices !== undefined ? { a: rng.pick(p.eachChoices), b: rng.pick(p.groupChoices), op: 'x' } : rng.pick(p.eqChoices);
    case 'sub':
      return p.tensChoices !== undefined && p.onesChoices !== undefined && rng.next() < 0.5
        ? { tens: rng.pick(p.tensChoices), ones: rng.pick(p.onesChoices) }
        : rng.pick(p.choices);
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
  // 만들기는 매트를 넘치게 채우는 경우도 지나가야 한다(센 수가 목표 30을 넘는 도움): 공급대 조각을 빈 칸에 자주 놓는다.
  if (def.type === 'place-value-build' && state.phase === 'manipulate' && rng.next() < 0.6) {
    const supply = pieces.filter((p) => !p.fixed && p.slot === null);
    const piece = supply.length > 0 ? rng.pick(supply) : undefined;
    const zone = piece?.kind === 'rod' ? 'rod' : 'unit';
    const free = slots.filter((s) => s.zone === zone && !pieces.some((p) => p.slot === s.id));
    if (piece !== undefined && free.length > 0) return { t: 'drop', pieceId: piece.id, at: { ...rng.pick(free).center } };
  }
  // 강 활동은 막대를 풀고(break-ten) 낱개를 강 칸에 옮겨야 강이 찬다: 그쪽으로 자주 치우친다(place-value-build와 같은 꼴).
  if (RIVER_ACTIVITIES.has(def.type) && state.phase === 'manipulate' && rng.next() < 0.6) {
    const river = (p: { slot: string | null }): boolean => p.slot !== null && p.slot.startsWith('rv');
    const outside = pieces.filter((p) => p.kind === 'unit' && !river(p));
    const sub = state.problem as Extract<Problem, { kind: 'sub' }>;
    const rod = pieces.find((p) => p.kind === 'rod');
    if (def.type === 'break-ten' && rod !== undefined && sub.b - pieces.filter(river).length > outside.length) return { t: 'tap', pieceId: rod.id }; // 풀 수 있으면 막대를 누른다
    const free = slots.filter((s) => s.zone === 'river' && !pieces.some((p) => p.slot === s.id));
    if (outside.length > 0 && free.length > 0) return { t: 'drop', pieceId: rng.pick(outside).id, at: { ...rng.pick(free).center } };
  }
  // 접시 활동은 더미 낱개를 덜 찬 접시의 빈 칸에 놓아야 접시가 차고 더미가 빈다: 그쪽으로 자주 치우친다(여러 덜 찬 접시 중 가장 찬 쪽을 자주 고른다).
  if (PLATE_ACTIVITIES.has(def.type) && state.phase === 'manipulate' && rng.next() < 0.6) {
    const pile = pieces.filter((p) => !p.fixed && p.slot === null);
    const free = slots.filter((s) => s.zone.startsWith('plate:') && s.zone !== 'plate:ref' && !pieces.some((p) => p.slot === s.id));
    if (pile.length > 0 && free.length > 0) {
      const load = (zone: string): number => pieces.filter((p) => p.slot !== null && slots.find((s) => s.id === p.slot)?.zone === zone).length;
      const fullest = Math.max(...free.map((s) => load(s.zone)));
      const pool = rng.next() < 0.7 ? free.filter((s) => load(s.zone) === fullest) : free;
      return { t: 'drop', pieceId: rng.pick(pile).id, at: { ...rng.pick(pool).center } };
    }
  }
  // 몇씩 몇 묶음은 접시 m개에 k개씩 놓아야 묻는 데까지 간다: "아직 k개가 안 된 접시 중 앞쪽 m개 안의 빈 칸"에 자주 놓고, 어느 정도 놓았으면 다 했어요를 누른다.
  if (def.type === 'build-groups' && state.phase === 'manipulate') {
    const { k, m } = state.problem as Extract<Problem, { kind: 'groups' }>;
    const load = (i: number): number => pieces.filter((p) => plateOf(p.slot) === i).length;
    if (rng.next() < 0.1 && pieces.some((p) => p.slot !== null)) return { t: 'submit' };
    const pile = pieces.filter((p) => p.slot === null);
    const open = slots.filter((s) => {
      const i = plateOf(s.id) ?? -1;
      return i < m && load(i) < k && !pieces.some((p) => p.slot === s.id);
    });
    if (rng.next() < 0.6 && pile.length > 0 && open.length > 0) return { t: 'drop', pieceId: rng.pick(pile).id, at: { ...rng.pick(open).center } };
  }
  // 뛰어 세기는 안 센 접시(막대)의 블록을 눌러야 끝까지 간다: 그쪽으로 자주 치우친다(센 접시를 다시 누르는 경우도 남는다).
  if (def.type === 'skip-count' && state.phase === 'manipulate' && rng.next() < 0.6) {
    const counted = (state as SkipCountState).counted;
    const fresh = pieces.filter((p) => !counted.includes(skipGroupOf(p.id) ?? -1));
    if (fresh.length > 0) return { t: 'tap', pieceId: rng.pick(fresh).id };
  }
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
      const countWords = allowedWords(step);
      const missing = new Set<string>();
      const badWords = new Set<string>();
      let said = 0;
      let beyondThirty = 0; // 서른을 넘게 센 도움(넘친 매트)에 닿았는지
      const lines = new Set<string>();
      let groupWords = 0; // 묶음 낱말로 센 횟수
      let solved = 0;
      for (let i = 0; i < SESSIONS; i++) {
        const ok = session(
          step,
          def,
          1000 * (i + 1) + step.id.length,
          (line, vars) => {
            lines.add(line);
            const frags = step.lines[line];
            if (frags === undefined) return void missing.add(`(줄 없음) ${line}`);
            const key = speechKey(renderLine(frags, vars, content.voiceIndex).speech);
            said++;
            if (key !== '' && !manifestKeys.has(key)) missing.add(key);
          },
          (words) => words.forEach((w) => {
            if (!countWords.has(w)) badWords.add(w);
            if (COUNT_WORDS.indexOf(w) >= 30) beyondThirty++;
            if (GROUP_WORDS.includes(w)) groupWords++;
          }),
        );
        if (ok) solved++;
      }
      expect([...missing]).toEqual([]);
      expect([...badWords]).toEqual([]);
      expect(said).toBeGreaterThan(SESSIONS); // 정책이 실제로 말을 끌어낸다
      expect(solved).toBeGreaterThan(0); // 정책이 풀이 끝까지 가기도 한다
      if (step.activity === 'place-value-build') expect(beyondThirty).toBeGreaterThan(0); // 넘친 매트까지 실제로 닿는다
      if (step.activity === 'make-groups') expect(groupWords).toBeGreaterThan(0); // 오답 도움의 묶음 세기에 실제로 닿는다
      if (step.activity === 'times-of') expect(lines.has('fillPlates')).toBe(true); // 덜 찬 접시 안내에 실제로 닿는다
      if (step.activity === 'build-groups') expect(lines.has('help') && lines.has('ask') && lines.has('equation') && groupWords > 0).toBe(true); // 틀린 다 했어요의 도움과 맞게 만든 뒤 묻기에 실제로 닿는다
      if (step.id === 'math.b4.s5') expect(lines.has('readTimes') && lines.has('help') && lines.has('equation') && groupWords > 0).toBe(true); // 두 수를 맞힌 뒤 읽기와 틀린 두 수의 도움(묶음 세기 포함), 곱 식에 실제로 닿는다
      if (!countsGroups(step)) expect(groupWords).toBe(0); // 2·3권 4단계 등은 묶음 낱말을 쓰지 않는다
      if (step.activity === 'skip-count') expect(lines.has('countTick') && lines.has('help')).toBe(true); // 누적 세기와 오답 도움에 실제로 닿는다
    });
  }
});

describe('K17 넘친 매트(결정적)', () => {
  const def = activities['place-value-build'] as ActivityDef;
  const slotZone = (id: string): string => (id.startsWith('rs') ? 'rod' : 'unit');

  /** 막대 칸 rods개, 낱개 칸 ones개를 채워 "다 했어요"를 누른 상태로 만든다. */
  function overfull(rods: number, ones: number): BaseState {
    let s = def.init({ kind: 'build', n: 24 }, { interaction: 'drag' });
    const put = (kind: 'rod' | 'unit', count: number): void => {
      for (let i = 0; i < count; i++) {
        const piece = def.pieces(s).find((p) => p.kind === kind && p.slot === null && !p.fixed) as { id: string };
        const slot = def.slots(s).find((sl) => sl.zone === kind && !def.pieces(s).some((p) => p.slot === sl.id));
        if (slot === undefined) throw new Error('빈 칸 없음');
        s = def.reduce(s, { t: 'drop', pieceId: piece.id, at: { ...slot.center } });
      }
    };
    put('rod', rods);
    put('unit', ones);
    expect(def.pieces(s).filter((p) => p.slot !== null && slotZone(p.slot) === 'unit')).toHaveLength(ones);
    return def.reduce(s, { t: 'submit' });
  }

  test('막대 3 + 낱개 19로 가득 채우면 마흔아홉까지 세고, 모든 낱말이 COUNT_WORDS에 있다', () => {
    const s = overfull(3, 19);
    const ct = s.effects.find((e) => e.t === 'countTogether') as { spoken: string[] } | undefined;
    expect(ct).toBeDefined();
    expect(ct!.spoken).toHaveLength(22);
    expect(ct!.spoken.at(-1)).toBe('마흔아홉');
    for (const w of ct!.spoken) expect(allowedWords({ activity: 'place-value-build' }).has(w), w).toBe(true);
    expect(MAX_COUNT).toBe(MAT_CAPACITY);
  });

  test('막대 3 + 낱개 5(서른다섯)처럼 서른을 넘는 매트도 낱말이 COUNT_WORDS 안에 있다', () => {
    const s = overfull(3, 5);
    const ct = s.effects.find((e) => e.t === 'countTogether') as { spoken: string[] };
    expect(ct.spoken.slice(-1)).toEqual(['서른다섯']);
    for (const w of ct.spoken) expect(allowedWords({ activity: 'place-value-build' }).has(w), w).toBe(true);
  });

  test('칸 용량을 넘는 수는 센 낱말이 없다(MAX_COUNT가 상한)', () => {
    const s = overfull(3, 19);
    const spoken = (s.effects.find((e) => e.t === 'countTogether') as { spoken: string[] }).spoken;
    expect(Math.max(...spoken.map((w) => COUNT_WORDS.indexOf(w) + 1))).toBe(MAX_COUNT);
  });
});
