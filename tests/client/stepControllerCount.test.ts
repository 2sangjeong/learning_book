import { expect, test, vi } from 'vitest';
import { choiceSpecFor } from '../../src/client/choiceSpec.js';
import { createStepController } from '../../src/client/stepController.js';
import type { ActivityView } from '../../src/client/view3d/contract.js';
import { loadContentFile } from '../../src/content/loader.js';
import { activities } from '../../src/logic/activities/index.js';
import type { Action, ActivityDef } from '../../src/logic/activities/contract.js';
import type { Event } from '../../src/logic/events.js';
import type { RenderedLine } from '../../src/logic/lines.js';
import type { Problem } from '../../src/logic/problem.js';
import { REAL_CONTENT } from '../fixtures/paths.js';

const step = loadContentFile(REAL_CONTENT).books[0]!.steps[0]!;
const activity = activities['count-objects'] as ActivityDef;
const tick = async (n = 8): Promise<void> => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

function setup(problem: Problem, holdSpeech: boolean) {
  const sent: Event[] = [];
  const said: string[] = [];
  const release: Array<() => void> = [];
  const cancel = vi.fn();
  let intent: ((a: Action) => void) | null = null;
  const view: ActivityView = {
    mount: () => {},
    render: () => {},
    reset: () => {},
    play: async () => {},
    onIntent: (cb) => { intent = cb; },
    unmount: () => {},
  };
  const ctl = createStepController({
    step,
    activity,
    generator: { next: () => problem },
    view,
    speaker: {
      available: true,
      say: (l: RenderedLine) => {
        said.push(l.speech);
        return holdSpeech ? new Promise<void>((r) => release.push(r)) : Promise.resolve();
      },
      count: () => async () => {},
      prefetch: () => {},
      cancel,
      unlock: () => {},
      lastLatencyMs: () => null,
      lastCacheStatus: () => null, setGaps: () => undefined, hasClips: () => false,
    },
    outbox: { push: (ev: Event) => { sent.push(ev); }, flush: async () => {} },
    api: { progress: async () => ({}) },
    profileId: 'kid',
    device: 'ipad',
    now: () => 1000,
    interaction: 'tap',
  });
  return { ctl, sent, said, release, cancel, emit: (a: Action) => intent?.(a) };
}

test('연달아 나오는 말은 앞 말이 끝나야 다음 말을 시작한다(순서 보장, 도중에 cancel 없음)', async () => {
  const h = setup({ kind: 'compare', left: 3, right: 7 }, true);
  h.ctl.start();
  await tick();
  expect(h.said).toEqual(['두 쪽을 비교해 볼까?']); // 다음 말(askCompare)은 첫 말이 끝날 때까지 기다린다
  h.release.shift()?.();
  await tick();
  expect(h.said).toEqual(['두 쪽을 비교해 볼까?', '어느 쪽이 더 많을까?']);
  expect(h.cancel).toHaveBeenCalledTimes(1); // begin의 새 문제 정리뿐
  h.ctl.dispose();
});

test('마지막 낱개: 낱개 수 읽기가 ask 읽기보다 먼저 줄을 선다(둘 다 말해진다)', async () => {
  const h = setup({ kind: 'count', n: 2, choices: [1, 2, 3] }, false);
  h.ctl.start();
  await tick();
  h.ctl.intent({ t: 'tap', pieceId: 'c0' });
  h.ctl.intent({ t: 'tap', pieceId: 'c1' });
  await tick();
  expect(h.said).toEqual(['블록을 하나씩 세어 볼까?', '하나', '둘', '모두 몇 개일까?']);
  h.ctl.dispose();
});

test('tap으로 낱개를 줄에 보내면 drag_drop 이벤트가 { onSlot: true, via: tap }으로 남는다, 무시된 tap은 남지 않는다', async () => {
  const h = setup({ kind: 'count', n: 3, choices: [2, 3, 4] }, false);
  h.ctl.start();
  h.ctl.intent({ t: 'tap', pieceId: 'c0' });
  h.ctl.intent({ t: 'tap', pieceId: 'c0' }); // 이미 놓은 낱개: 무시
  const drops = h.sent.filter((e) => e.type === 'drag_drop');
  expect(drops).toHaveLength(1);
  expect(drops[0]).toMatchObject({ pieceId: 'c0', onSlot: true, via: 'tap' });
  h.ctl.dispose();
});

test('비교 문제는 숫자·왼쪽오른쪽 카드를 보이지 않는다(더미를 눌러 답한다)', () => {
  expect(choiceSpecFor({ kind: 'compare', left: 3, right: 7 })).toBeNull();
  expect(choiceSpecFor({ kind: 'count', n: 3, choices: [2, 3, 4] })).toEqual({ kind: 'number', choices: [2, 3, 4] });
});
