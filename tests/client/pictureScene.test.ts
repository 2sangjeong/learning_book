// 그림을 식으로의 칸·기호·숫자 그림: viewBox 범위, 다시 그릴 때 열쇠, 컨트롤러가 scene·묶음 시작을 뷰·박자에 넘기는지.
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import type { Api } from '../../src/client/api.js';
import { createStepController } from '../../src/client/stepController.js';
import type { ActivityView } from '../../src/client/view3d/contract.js';
import { boxActive, pictureShapes, pictureViewBox, pieceOpacity, roundedRectPath, sceneKey } from '../../src/client/view3d/views/pictureOverlay.js';
import type { ContentDoc, StepDef } from '../../src/content/types.js';
import { activities } from '../../src/logic/activities/index.js';
import type { ActivityDef, Effect, PictureScene } from '../../src/logic/activities/contract.js';
import type { ToEquationState } from '../../src/logic/activities/toEquation.js';
import type { Event } from '../../src/logic/events.js';
import type { Problem } from '../../src/logic/problem.js';
import { REPO_ROOT } from '../fixtures/paths.js';

const def = activities['to-equation'] as ActivityDef<ToEquationState>;
const full = JSON.parse(readFileSync(`${REPO_ROOT}/content/math.json`, 'utf8')) as ContentDoc;
const step = full.books.flatMap((b) => b.steps).find((s) => s.id === 'math.b2.s4') as StepDef;
const P: Problem = { kind: 'equation', a: 17, b: 8, sum: 25, eqChoices: [{ a: 16, b: 8 }, { a: 17, b: 8 }, { a: 17, b: 9 }], choices: [24, 25, 26] };
const state = def.init(P, { interaction: 'drag' });

test('viewBox는 칸·기호·숫자 자리(extent)까지 담는다', () => {
  const scene = def.scene!(state) as PictureScene;
  const shapes = pictureShapes(def.pieces(state));
  const withScene = pictureViewBox(shapes, scene)!;
  const without = pictureViewBox(shapes)!;
  expect(withScene.x).toBeLessThan(scene.extent.x);
  expect(withScene.x + withScene.w).toBeGreaterThan(scene.extent.x + scene.extent.w);
  expect(withScene.y + withScene.h).toBeGreaterThan(scene.extent.y + scene.extent.h);
  expect(withScene.w).toBeGreaterThan(without.w);
  expect(pictureViewBox([], scene)).toBeNull();
});

test('sceneKey: 칸·글자 내용이 바뀌면 열쇠가 바뀌고, 같으면 같다. scene 없으면 조각만', () => {
  const shapes = pictureShapes(def.pieces(state));
  const first = def.scene!(state) as PictureScene;
  const next = def.scene!(def.reduce(def.reduce(state, { t: 'effectsConsumed' }), { t: 'answer', value: { a: 17, b: 8 } })) as PictureScene;
  expect(sceneKey(shapes, first)).toBe(sceneKey(shapes, def.scene!(state) as PictureScene));
  expect(sceneKey(shapes, first)).not.toBe(sceneKey(shapes, next));
  expect(sceneKey(shapes, null)).toBe(shapes.map((s) => s.id).join(','));
});

test('roundedRectPath는 네 모서리를 둥글게 닫는다', () => {
  const d = roundedRectPath(0, 0, 10, 5, 1);
  expect(d.startsWith('M1 0')).toBe(true);
  expect(d.match(/A/g)).toHaveLength(4);
  expect(d.endsWith('Z')).toBe(true);
});

test('컨트롤러: render에 activity의 scene을 넘기고, 같이 세기 박자에 묶음 시작을 넘긴다', async () => {
  const scenes: Array<PictureScene | null | undefined> = [];
  const counts: Array<[string[], number[] | undefined]> = [];
  const played: Effect[] = [];
  const view: ActivityView = {
    mount: () => {},
    render: (_p, _s, scene) => { scenes.push(scene); },
    reset: () => {},
    play: async (e) => { played.push(e); },
    onIntent: () => {},
    unmount: () => {},
  };
  const ctl = createStepController({
    step,
    activity: def as unknown as ActivityDef,
    generator: { next: () => P },
    view,
    speaker: { available: true, say: async () => {}, count: (w, g) => { counts.push([w, g]); return async () => {}; }, prefetch: () => {}, cancel: () => {}, unlock: () => {}, lastLatencyMs: () => null, lastCacheStatus: () => null, setGaps: () => undefined, hasClips: () => false },
    outbox: { push: (_ev: Event) => {}, flush: async () => {} },
    api: { progress: async () => ({}) } as unknown as Api,
    profileId: 'kid1',
    device: 'ipad',
    now: () => Date.now(),
  });
  ctl.start();
  await vi.waitFor(() => expect(scenes.length).toBeGreaterThan(0));
  expect(scenes.at(-1)?.texts.map((t) => t.text)).toEqual(['+', '=', '?']);
  ctl.answer({ a: 16, b: 8 });
  await vi.waitFor(() => expect(counts).toHaveLength(1));
  expect(counts[0]?.[1]).toEqual([8]);
  expect(counts[0]?.[0]).toHaveLength(16);
  ctl.dispose?.();
});

// ── 빼기 그림(op '-'): 빗금 ──
const SUB: Problem = { kind: 'equation', op: '-', a: 23, b: 5, sum: 18, eqChoices: [{ a: 23, b: 5, op: '-' }, { a: 23, b: 5, op: '+' }, { a: 22, b: 5, op: '-' }], choices: [17, 18, 19] };

test('pieceOpacity: 빗금 조각은 옅게, 강조 중이면 1, 빗금 없는 조각은 늘 1', () => {
  expect(pieceOpacity(true, false)).toBe(0.35);
  expect(pieceOpacity(true, true)).toBe(1);
  expect(pieceOpacity(false, false)).toBe(1);
  expect(pieceOpacity(false, true)).toBe(1);
});

test('pictureShapes: 빗금 조각(takenAway)만 struck이다', () => {
  const shapes = pictureShapes(def.pieces(def.init(SUB, { interaction: 'drag' })));
  expect(shapes.filter((s) => s.struck === true).map((s) => s.id)).toEqual(['at8', 'at9', 'au0', 'au1', 'au2']);
  expect(shapes.filter((s) => s.struck !== true).every((s) => !('struck' in s))).toBe(true);
});

test('sceneKey: 같은 조각 id여도 빗금이 다르면 열쇠가 다르다(17−3 → 17−4), 빗금 없는 그림은 id만', () => {
  const key = (b: number): string => {
    const p: Problem = { ...(SUB as Extract<Problem, { kind: 'equation' }>), a: 17, b, sum: 17 - b };
    return sceneKey(pictureShapes(def.pieces(def.init(p, { interaction: 'drag' }))), null);
  };
  expect(key(3)).not.toBe(key(4));
});

describe('boxActive(칸 강조 규칙)', () => {
  test('접시 칸 p0u는 접시 단위 강조(p0u)일 때만 굵어진다 — 점 하나(p0u1)는 칸을 건드리지 않는다', () => {
    expect(boxActive('p0u', 'p0u')).toBe(true);
    expect(boxActive('p0u', 'p0u1')).toBe(false);
    expect(boxActive('p0u', 'p0u10')).toBe(false);
    expect(boxActive('p1u', 'p0u')).toBe(false);
    expect(boxActive('p1u', 'p10u')).toBe(false);
    expect(boxActive('p0u', null)).toBe(false);
  });
  test('덧셈·뺄셈 칸(a·b)은 그 칸 조각 id의 앞부분으로 맞춘다, 합 칸(빈 문자열)은 늘 꺼 둔다', () => {
    expect(boxActive('a', 'au3')).toBe(true);
    expect(boxActive('a', 'ar0')).toBe(true);
    expect(boxActive('a', 'bu0')).toBe(false);
    expect(boxActive('b', 'bu2')).toBe(true);
    expect(boxActive('', 'au3')).toBe(false);
    expect(boxActive('a', null)).toBe(false);
  });
});
