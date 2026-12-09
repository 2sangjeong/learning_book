import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { canEnterStep, dotAction, PEEK_NEEDS_PIN, effectiveMode, mapModel, pendingBookCard, resumeTarget } from '../../src/client/mapModel.js';
import type { BookDef, ContentDoc, StepDef } from '../../src/content/types.js';
import { computeUnlocks, type ProgressMap, type StepProgress } from '../../src/logic/mastery.js';
import { REPO_ROOT } from '../fixtures/paths.js';

const slice = JSON.parse(readFileSync(`${REPO_ROOT}/content/math.slice.json`, 'utf8')) as ContentDoc;
const step = (id: string): StepDef => ({ ...(slice.books[1]!.steps[0] as StepDef), id });
const book = (id: string, available: boolean, steps: StepDef[]): BookDef => ({ id, title: id, icon: 'x', available, steps });
const prog = (stepId: string, state: StepProgress['state']): StepProgress => ({ stepId, cleanKeys: [], state });

test('mapModel: 3·4권 available=false, 완료 동그라미, 권 완료 시 stamp=true', () => {
  const content: ContentDoc = {
    ...slice,
    books: [
      book('math.b1', true, [step('math.b1.s1'), step('math.b1.s2')]),
      book('math.b2', true, [step('math.b2.s1')]),
      book('math.b3', false, []),
      book('math.b4', false, []),
    ],
  };
  const progress: ProgressMap = {
    'math.b1.s1': prog('math.b1.s1', 'complete'),
    'math.b1.s2': prog('math.b1.s2', 'complete'),
    'math.b2.s1': prog('math.b2.s1', 'open'),
  };
  const m = mapModel(content, progress);
  expect(m.map((r) => r.available)).toEqual([true, true, false, false]);
  expect(m.map((r) => r.stamp)).toEqual([true, false, false, false]);
  expect(m[0]!.steps).toEqual([
    { id: 'math.b1.s1', state: 'complete' },
    { id: 'math.b1.s2', state: 'complete' },
  ]);
  expect(m[1]!.steps).toEqual([{ id: 'math.b2.s1', state: 'open' }]);
});

test('mapModel: 진도에 없는 단계는 locked, 사용할 수 없는 권은 stamp=false', () => {
  const m = mapModel(slice, {});
  expect(m).toHaveLength(4);
  expect(m.map((r) => r.available)).toEqual([false, true, false, false]); // slice는 1권도 아직 닫혀 있다
  expect(m.every((r) => !r.stamp)).toBe(true);
  expect(m[1]!.steps).toEqual([{ id: 'math.b2.s2', state: 'locked' }]);
});

test('resumeTarget: open이면 play, awaitingConfirm이면 explain, 없으면 null', () => {
  const content: ContentDoc = { ...slice, books: [book('math.b2', true, [step('math.b2.s2'), step('math.b2.s3')])] };
  expect(resumeTarget(content, { 'math.b2.s2': prog('math.b2.s2', 'open') }, 'drag')).toEqual({ stepId: 'math.b2.s2', mode: 'play' });
  expect(resumeTarget(content, { 'math.b2.s2': prog('math.b2.s2', 'awaitingConfirm') }, 'drag')).toEqual({ stepId: 'math.b2.s2', mode: 'explain' });
  expect(
    resumeTarget(content, { 'math.b2.s2': prog('math.b2.s2', 'complete'), 'math.b2.s3': prog('math.b2.s3', 'complete') }, 'drag'),
  ).toBeNull();
});

const twoBooks: ContentDoc = {
  ...slice,
  books: [
    book('math.b1', true, [step('math.b1.s1'), step('math.b1.s2')]),
    book('math.b2', true, [step('math.b2.s1'), step('math.b2.s2')]),
    book('math.b3', false, []),
    book('math.b4', false, []),
  ],
};
const done1: ProgressMap = { 'math.b1.s1': prog('math.b1.s1', 'complete'), 'math.b1.s2': prog('math.b1.s2', 'complete') };

test('mapModel: 1권 모두 complete → stamp true + 조형물 경로, 2권 첫 단계 open·나머지 locked', () => {
  const m = mapModel(twoBooks, computeUnlocks(twoBooks, done1, 'drag'));
  expect(m.map((r) => r.stamp)).toEqual([true, false, false, false]);
  expect(m.map((r) => r.sculpture)).toEqual(['/sculptures/math.b1.svg', null, null, null]);
  expect(m[1]!.steps).toEqual([
    { id: 'math.b2.s1', state: 'open' },
    { id: 'math.b2.s2', state: 'locked' },
  ]);
});

test('mapModel: 3·4권은 끝낼 수 없어 stamp·조형물이 없다', () => {
  const m = mapModel(twoBooks, computeUnlocks(twoBooks, done1, 'drag'));
  expect(m.slice(2).every((r) => !r.stamp && r.sculpture === null && !r.available)).toBe(true);
});

test('pendingBookCard: 도장이 있고 아직 카드를 보인 적 없는 첫 권만(보인 권·미완료 권은 건너뜀)', () => {
  const m = mapModel(twoBooks, computeUnlocks(twoBooks, done1, 'drag'));
  expect(pendingBookCard(m, [])).toBe('math.b1');
  expect(pendingBookCard(m, ['math.b1'])).toBeNull();
  expect(pendingBookCard(mapModel(twoBooks, {}), [])).toBeNull();
});
test('dotAction: 상태와 권 사용 여부에 따라 동그라미를 누르면 할 일이 정해진다', () => {
  expect(dotAction('open', true)).toBe('play');
  expect(dotAction('complete', true)).toBe('review');
  expect(dotAction('awaitingConfirm', true)).toBe('explain');
  expect(dotAction('locked', true)).toBe('peek');
  expect(dotAction('locked', false)).toBe('none');
});
test('canEnterStep: PIN 보류(false)면 peek는 잠긴 단계에도 열리고, PIN 필요(true)면 허가가 있어야 한다. normal·review는 잠긴 단계에 못 들어간다', () => {
  expect(canEnterStep('locked', 'peek', false, false)).toBe(true);
  expect(canEnterStep('locked', 'peek', false, true)).toBe(false);
  expect(canEnterStep('locked', 'peek', true, true)).toBe(true);
  for (const mode of ['normal', 'review'] as const) {
    for (const needsPin of [false, true]) {
      expect(canEnterStep('locked', mode, true, needsPin)).toBe(false);
      expect(canEnterStep('open', mode, false, needsPin)).toBe(true);
      expect(canEnterStep('complete', mode, false, needsPin)).toBe(true);
    }
  }
  expect(PEEK_NEEDS_PIN).toBe(false);
});

test('effectiveMode: peek는 잠긴 단계에서만, review는 끝낸 단계에서만 그대로이고 아니면 normal(풀이가 조용히 사라지지 않게). 상태를 모르면 review·peek는 null', () => {
  const states = ['locked', 'open', 'awaitingConfirm', 'complete'] as const;
  expect(states.map((s) => effectiveMode(s, 'peek'))).toEqual(['peek', 'normal', 'normal', 'normal']);
  expect(states.map((s) => effectiveMode(s, 'review'))).toEqual(['normal', 'normal', 'normal', 'review']);
  expect(states.map((s) => effectiveMode(s, 'normal'))).toEqual(['normal', 'normal', 'normal', 'normal']);
  expect(effectiveMode(undefined, 'peek')).toBeNull();
  expect(effectiveMode(undefined, 'review')).toBeNull();
  expect(effectiveMode(undefined, 'normal')).toBe('normal');
});
