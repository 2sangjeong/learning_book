// 더하기 숲 3단계(cross-ten): 묶은 뒤 안내 문장(keepGoing)이 끝나고 8초 동안 아이가 가만히 있으면 컨트롤러가 autoPlace를 보낸다(bug31).
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createStepController, IDLE_AUTOPLACE_MS } from '../../src/client/stepController.js';
import type { ActivityView } from '../../src/client/view3d/contract.js';
import type { Action, ActivityDef, BaseState, Effect, PieceView } from '../../src/logic/activities/contract.js';
import { activities } from '../../src/logic/activities/index.js';
import type { Problem } from '../../src/logic/problem.js';
import { steps } from '../fixtures/steps.js';

const base = activities['cross-ten'] as ActivityDef;
const P: Problem = { kind: 'add', a: 15, b: 7, sum: 22, choices: [21, 22, 23], tensChoices: [1, 2, 3], onesChoices: [2, 3, 4] };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(opts: { sayGate?: Promise<void> } = {}) {
  const autoCalls: number[] = [];
  let n = 0;
  const activity: ActivityDef = {
    ...base,
    reduce: (s, a) => {
      if (a.t === 'autoPlace') autoCalls.push(n);
      return base.reduce(s, a);
    },
  };
  let intentCb: ((a: Action) => void) | null = null;
  let touchCb: (() => void) | null = null;
  const view: ActivityView = {
    mount: () => {},
    render: () => {},
    reset: () => {},
    play: async (_e: Effect) => {},
    onIntent: (cb) => { intentCb = cb; },
    onTouch: (cb) => { touchCb = cb; },
    unmount: () => {},
  };
  const said: string[] = [];
  const ctl = createStepController({
    step: steps.b2s3,
    activity,
    generator: { next: () => P },
    view,
    speaker: {
      available: true,
      say: async (l) => {
        said.push(l.display);
        if (opts.sayGate !== undefined && l.display.startsWith('10개가')) await opts.sayGate;
      },
      count: () => async () => {},
      prefetch: () => {},
      cancel: () => {},
      unlock: () => {},
      lastLatencyMs: () => null,
      lastCacheStatus: () => null,
      setGaps: () => undefined,
      hasClips: () => false,
    },
    outbox: { push: () => {}, flush: async () => {} },
    api: { progress: async () => ({}) },
    profileId: 'kid',
    device: 'ipad',
    now: () => 1_000_000 + n,
    equationHoldMs: 0,
    ui: { setLine: () => {}, setChoices: () => {} },
  });
  const slots = base.slots(base.init(P, { interaction: 'drag' }));
  const fill = (from: number, to: number, start: number): void => {
    for (let i = from; i < to; i++) ctl.intent({ t: 'drop', pieceId: 'l' + i, at: (slots[start + i - from] as { center: { x: number; y: number } }).center });
  };
  const phase = (): string => ctl.state().phase;
  const advance = async (ms: number): Promise<void> => {
    n += ms;
    await vi.advanceTimersByTimeAsync(ms);
  };
  return { ctl, fill, phase, advance, autoCalls, said, touch: () => touchCb?.(), emit: (a: Action) => intentCb?.(a), pieces: () => (ctl.state() as BaseState & { pieces: PieceView[] }).pieces };
}

/** 묶는 놓기까지 하고 keepGoing 문장이 끝나기를 기다린다 */
async function bundled(h: ReturnType<typeof setup>): Promise<void> {
  h.ctl.start();
  await h.advance(0);
  h.fill(0, 5, 5);
  await h.advance(0);
}

test('idle: keepGoing 문장이 끝난 뒤 8초 가만히 있으면 autoPlace 한 번 → 질문, 남은 낱개가 칸에', async () => {
  const h = setup();
  await bundled(h);
  expect(h.said).toContain('10개가 막대가 됐네! 남은 것도 옮겨 볼까?');
  await h.advance(IDLE_AUTOPLACE_MS - 1);
  expect(h.phase()).toBe('manipulate');
  expect(h.autoCalls).toHaveLength(0);
  await h.advance(1);
  expect(h.autoCalls).toHaveLength(1);
  expect(h.phase()).toBe('ask');
  expect(h.pieces().filter((p) => p.kind === 'unit' && !p.fixed).every((p) => p.slot !== null)).toBe(true);
  await h.advance(IDLE_AUTOPLACE_MS * 3);
  expect(h.autoCalls).toHaveLength(1);
  h.ctl.dispose();
});

test('idle: 8초는 keepGoing 문장이 끝난 때부터 센다(읽는 중에는 세지 않는다)', async () => {
  let release: () => void = () => {};
  const h = setup({ sayGate: new Promise<void>((r) => { release = r; }) });
  await bundled(h);
  await h.advance(IDLE_AUTOPLACE_MS * 2);
  expect(h.autoCalls).toHaveLength(0);
  release();
  await h.advance(IDLE_AUTOPLACE_MS - 1);
  expect(h.autoCalls).toHaveLength(0);
  await h.advance(1);
  expect(h.autoCalls).toHaveLength(1);
  h.ctl.dispose();
});

test('idle: keepGoing 읽기가 reject해도 8초 뒤 autoPlace가 돈다(멈춤 방지가 speaker 계약에 걸리지 않는다)', async () => {
  let fail: () => void = () => {};
  const h = setup({ sayGate: new Promise<void>((_r, rej) => { fail = () => rej(new Error('speaker failed')); }) });
  await bundled(h);
  fail();
  await h.advance(0);
  expect(h.autoCalls).toHaveLength(0);
  await h.advance(IDLE_AUTOPLACE_MS - 1);
  expect(h.phase()).toBe('manipulate');
  expect(h.autoCalls).toHaveLength(0);
  await h.advance(1);
  expect(h.autoCalls).toHaveLength(1);
  expect(h.phase()).toBe('ask');
  h.ctl.dispose();
});

test('idle: pointerdown이나 놓기가 있으면 8초를 다시 센다', async () => {
  const h = setup();
  await bundled(h);
  await h.advance(5000);
  h.touch();
  await h.advance(IDLE_AUTOPLACE_MS - 1);
  expect(h.autoCalls).toHaveLength(0);
  h.fill(5, 6, 0); // 남은 낱개 하나를 직접 놓는다
  await h.advance(IDLE_AUTOPLACE_MS - 1);
  expect(h.autoCalls).toHaveLength(0);
  expect(h.phase()).toBe('manipulate');
  await h.advance(1);
  expect(h.autoCalls).toHaveLength(1);
  expect(h.phase()).toBe('ask');
  h.ctl.dispose();
});

test('idle: 아이가 남은 낱개를 모두 직접 놓으면(ask) 타이머가 지워져 autoPlace를 보내지 않는다', async () => {
  const h = setup();
  await bundled(h);
  h.fill(5, 7, 0);
  await h.advance(0);
  expect(h.phase()).toBe('ask');
  await h.advance(IDLE_AUTOPLACE_MS * 3);
  expect(h.autoCalls).toHaveLength(0);
  h.ctl.dispose();
});

test('idle: 문제를 건너뛰거나 단계를 떠나면(dispose) 보내지 않는다', async () => {
  const h = setup();
  await bundled(h);
  await h.advance(IDLE_AUTOPLACE_MS - 1);
  h.ctl.skip();
  await h.advance(IDLE_AUTOPLACE_MS * 3);
  expect(h.autoCalls).toHaveLength(0);

  const g = setup();
  await bundled(g);
  await g.advance(IDLE_AUTOPLACE_MS - 1);
  g.ctl.dispose();
  await g.advance(IDLE_AUTOPLACE_MS * 3);
  expect(g.autoCalls).toHaveLength(0);
});

test('idle: 묶기 전에는 타이머가 없다(keepGoing이 나오지 않는다)', async () => {
  const h = setup();
  h.ctl.start();
  await h.advance(0);
  h.fill(0, 3, 5);
  await h.advance(IDLE_AUTOPLACE_MS * 3);
  expect(h.autoCalls).toHaveLength(0);
  expect(h.phase()).toBe('manipulate');
  h.ctl.dispose();
});
