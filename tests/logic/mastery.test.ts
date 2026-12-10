import { describe, expect, test } from 'vitest';
import { loadContentFile } from '../../src/content/loader.js';
import type { ContentDoc, StepDef } from '../../src/content/types.js';
import {
  MasteryError,
  applyConfirm,
  applySolve,
  bookComplete,
  computeUnlocks,
  nextStep,
  type ProgressMap,
  type StepProgress,
} from '../../src/logic/mastery.js';

const full = loadContentFile('content/math.json');
const slice = loadContentFile('content/math.slice.json');
const stepOf = (c: ContentDoc, id: string): StepDef => {
  const s = c.books.flatMap((b) => b.steps).find((x) => x.id === id);
  if (s === undefined) throw new Error(id);
  return s;
};
const plain = stepOf(full, 'math.b1.s1'); // N=3, parentConfirm false
const core = stepOf(full, 'math.b1.s3'); // N=3, parentConfirm true
const breakTenStep = stepOf(full, 'math.b3.s3'); // N=3, parentConfirm true (3권 핵심)
const buildGroupsStep = stepOf(full, 'math.b4.s3'); // N=3, parentConfirm true (4권 핵심)
const open = (stepId: string): StepProgress => ({ stepId, cleanKeys: [], state: 'open' });
const ev = (problemKey: string, clean = true): { problemKey: string; clean: boolean; ts: string } => ({ problemKey, clean, ts: 't' });
const solveAll = (p: StepProgress, step: StepDef, keys: string[]): StepProgress => keys.reduce((acc, k) => applySolve(acc, step, ev(k)), p);
const states = (m: ProgressMap): Record<string, string> => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.state]));
const done = (id: string): StepProgress => ({ stepId: id, cleanKeys: ['a', 'b', 'c'], state: 'complete' });
const b1Done: ProgressMap = Object.fromEntries(['s1', 's2', 's3', 's4'].map((s) => [`math.b1.${s}`, done(`math.b1.${s}`)]));

describe('applySolve / applyConfirm', () => {
  test('서로 다른 clean 3개 → complete', () => {
    const p = solveAll(open(plain.id), plain, ['count:3', 'count:4', 'count:5']);
    expect(p.state).toBe('complete');
    expect(p.cleanKeys).toEqual(['count:3', 'count:4', 'count:5']);
    expect(p.completedAt).toBe('t');
  });
  test('같은 키 두 번은 한 번만 센다', () => {
    const p = solveAll(open(plain.id), plain, ['count:3', 'count:3', 'count:3']);
    expect(p.cleanKeys).toEqual(['count:3']);
    expect(p.state).toBe('open');
  });
  test('clean:false는 세지 않는다', () => {
    let p = open(plain.id);
    for (const k of ['count:3', 'count:4', 'count:5']) p = applySolve(p, plain, ev(k, false));
    expect(p.cleanKeys).toEqual([]);
    expect(p.state).toBe('open');
  });
  test('parentConfirm: 3개 → awaitingConfirm, applyConfirm → complete', () => {
    const p = solveAll(open(core.id), core, ['bundle:11', 'bundle:12', 'bundle:13']);
    expect(p.state).toBe('awaitingConfirm');
    expect(p.confirmedAt).toBeUndefined();
    const c = applyConfirm(p, core, 'T2');
    expect(c.state).toBe('complete');
    expect(c.confirmedAt).toBe('T2');
    expect(c.cleanKeys).toEqual(p.cleanKeys);
  });
  test('awaitingConfirm이 아니면 applyConfirm은 MasteryError(not-ready)', () => {
    for (const state of ['locked', 'open', 'complete'] as const) {
      const p: StepProgress = { stepId: core.id, cleanKeys: [], state };
      expect(() => applyConfirm(p, core, 't')).toThrowError(MasteryError);
      expect(() => applyConfirm(p, core, 't')).toThrowError(expect.objectContaining({ code: 'not-ready' }));
    }
  });
  test('open이 아닌 단계는 풀이를 반영하지 않는다', () => {
    for (const state of ['locked', 'awaitingConfirm', 'complete'] as const) {
      const p: StepProgress = { stepId: plain.id, cleanKeys: [], state };
      expect(applySolve(p, plain, ev('count:3'))).toBe(p);
    }
  });
  test('K16 속성: bundle-ten에 무작위 solve 1,000번 → applyConfirm 없이는 complete 0건', () => {
    let seed = 16;
    const rnd = (n: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % n;
    };
    let p = open(core.id);
    let completes = 0;
    for (let i = 0; i < 1000; i++) {
      p = applySolve(p, core, ev(`bundle:${11 + rnd(19)}`, rnd(10) !== 0));
      if (p.state === 'complete') completes++;
    }
    expect(completes).toBe(0);
    expect(p.state).toBe('awaitingConfirm');
  });
});

describe('K16 break-ten(math.b3.s3)', () => {
  test('무작위 clean 풀이 100번을 넣어도 complete 0건, 마지막 state는 awaitingConfirm', () => {
    expect(breakTenStep.activity).toBe('break-ten');
    expect(breakTenStep.mastery.parentConfirm).toBe(true);
    let seed = 38;
    const rnd = (n: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % n;
    };
    let p = open(breakTenStep.id);
    let completes = 0;
    for (let i = 0; i < 100; i++) {
      p = applySolve(p, breakTenStep, ev(`sub:${11 + rnd(20)}-${2 + rnd(8)}`));
      if (p.state === 'complete') completes++;
    }
    expect(completes).toBe(0);
    expect(p.state).toBe('awaitingConfirm');
  });
});

describe('K16 build-groups(math.b4.s3)', () => {
  test('무작위 clean 풀이 100번을 넣어도 complete 0건, 마지막 state는 awaitingConfirm', () => {
    expect(buildGroupsStep.activity).toBe('build-groups');
    expect(buildGroupsStep.mastery.parentConfirm).toBe(true);
    let seed = 46;
    const rnd = (n: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed >>> 16) % n; // 낮은 비트는 주기가 짧아 키가 몇 개로 몰린다
    };
    let p = open(buildGroupsStep.id);
    let completes = 0;
    for (let i = 0; i < 100; i++) {
      p = applySolve(p, buildGroupsStep, ev(`groups:${2 + rnd(4)}x${2 + rnd(4)}`));
      if (p.state === 'complete') completes++;
    }
    expect(completes).toBe(0);
    expect(p.state).toBe('awaitingConfirm');
  });
});

describe('computeUnlocks / nextStep / bookComplete', () => {
  test('drag: 처음엔 math.b1.s1만 open', () => {
    const m = computeUnlocks(full, {}, 'drag');
    expect(Object.keys(m)).toHaveLength(full.books.flatMap((b) => b.steps).length);
    const opens = Object.entries(m).filter(([, v]) => v.state === 'open').map(([k]) => k);
    expect(opens).toEqual(['math.b1.s1']);
    expect(m['math.b1.s2']).toEqual({ stepId: 'math.b1.s2', cleanKeys: [], state: 'locked' });
  });
  test('drag: b1.s1 complete → b1.s2 open; 1권 전부 complete → b2.s1 open', () => {
    const m1 = computeUnlocks(full, { 'math.b1.s1': done('math.b1.s1') }, 'drag');
    expect(states(m1)['math.b1.s2']).toBe('open');
    expect(states(m1)['math.b1.s3']).toBe('locked');
    const m2 = computeUnlocks(full, b1Done, 'drag');
    expect(states(m2)['math.b2.s1']).toBe('open');
    expect(states(m2)['math.b2.s2']).toBe('locked');
  });
  test('drag: awaitingConfirm은 다음 단계를 열지 않고 상태·cleanKeys를 보존한다', () => {
    const wait: StepProgress = { stepId: 'math.b1.s3', cleanKeys: ['x', 'y', 'z'], state: 'awaitingConfirm' };
    const partial: StepProgress = { stepId: 'math.b1.s2', cleanKeys: ['fill:3'], state: 'open' };
    const m = computeUnlocks(full, { 'math.b1.s1': done('math.b1.s1'), 'math.b1.s2': done('math.b1.s2'), 'math.b1.s3': wait }, 'drag');
    expect(m['math.b1.s3']).toEqual(wait);
    expect(states(m)['math.b1.s4']).toBe('locked');
    expect(computeUnlocks(full, { 'math.b1.s1': done('math.b1.s1'), 'math.b1.s2': partial }, 'drag')['math.b1.s2']?.cleanKeys).toEqual(['fill:3']);
  });
  test('available:false 권은 모두 locked', () => {
    const doc: ContentDoc = { ...full, books: full.books.map((b, i) => (i === 0 ? { ...b, available: false } : b)) };
    for (const mode of ['drag', 'tap'] as const) {
      const m = computeUnlocks(doc, {}, mode);
      for (const s of doc.books[0]?.steps ?? []) expect(m[s.id]?.state).toBe('locked');
    }
    // 사용할 수 없는 권은 뒤 권을 막지 않는다
    expect(states(computeUnlocks(doc, {}, 'drag'))['math.b2.s1']).toBe('open');
  });
  test('tap: count-objects 단계만 open, 완료해도 b1.s2 locked, 완료 후 solve 계속 가능', () => {
    const m = computeUnlocks(full, {}, 'tap');
    expect(Object.entries(m).filter(([, v]) => v.state === 'open').map(([k]) => k)).toEqual(['math.b1.s1']);
    const finished = solveAll(open(plain.id), plain, ['count:3', 'count:4', 'count:5']);
    const m2 = computeUnlocks(full, { [plain.id]: finished }, 'tap');
    expect(m2[plain.id]?.state).toBe('complete');
    expect(m2['math.b1.s2']?.state).toBe('locked');
    // 완료 뒤에도 풀이를 받을 수 있고(진도는 그대로) 이미 센 키는 보존된다
    expect(applySolve(finished, plain, ev('count:9'))).toBe(finished);
    expect(m2[plain.id]?.cleanKeys).toHaveLength(3);
  });
  test('nextStep: 첫 open·미완료 단계, 없으면 null', () => {
    expect(nextStep(full, {}, 'drag')).toBe('math.b1.s1');
    expect(nextStep(full, { 'math.b1.s1': done('math.b1.s1') }, 'drag')).toBe('math.b1.s2');
    expect(nextStep(full, b1Done, 'drag')).toBe('math.b2.s1');
    const all: ProgressMap = { ...b1Done };
    for (const s of ['s1', 's2', 's3', 's4']) all[`math.b2.${s}`] = done(`math.b2.${s}`);
    expect(nextStep(full, all, 'drag')).toBe('math.b3.s1'); // 3권은 열려 있어 2권을 마치면 3권 1단계가 다음이다
    for (const s of ['s1', 's2', 's3', 's4']) all[`math.b3.${s}`] = done(`math.b3.${s}`);
    expect(nextStep(full, all, 'drag')).toBe('math.b4.s1'); // 4권도 열려 있어 3권을 마치면 4권 1단계가 다음이다
    for (const s of ['s1', 's2', 's3', 's4', 's5']) all[`math.b4.${s}`] = done(`math.b4.${s}`);
    expect(nextStep(full, all, 'drag')).toBeNull(); // 열린 권을 모두 마치면 다음은 없다
    expect(nextStep(full, { [plain.id]: done(plain.id) }, 'tap')).toBeNull();
  });
  test('bookComplete: 모든 단계 complete일 때만, 단계 없는 권은 아님', () => {
    const [b1, , b3] = full.books;
    if (b1 === undefined || b3 === undefined) throw new Error('books');
    expect(bookComplete(b1, b1Done)).toBe(true);
    expect(bookComplete(b1, { ...b1Done, 'math.b1.s4': { ...done('math.b1.s4'), state: 'awaitingConfirm' } })).toBe(false);
    expect(bookComplete(b1, {})).toBe(false);
    expect(bookComplete(b3, {})).toBe(false);
  });
  test('slice 내용: b2.s2가 처음부터 open', () => {
    const m = computeUnlocks(slice, {}, 'drag');
    expect(states(m)).toEqual({ 'math.b2.s2': 'open' });
    expect(nextStep(slice, {}, 'drag')).toBe('math.b2.s2');
    expect(nextStep(slice, {}, 'tap')).toBeNull();
  });
});
