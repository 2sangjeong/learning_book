import { expect, test, vi } from 'vitest';
import type { Route } from '../../src/client/router.js';
import { createVoicePreview } from '../../src/client/voicePreview.js';

const LINES = ['가', '나'];
const COUNT = ['하나', '둘'];

function setup(route: Route, over: { has?: boolean; voice?: string } = {}) {
  const speaker = {
    cancel: vi.fn(),
    hasClips: vi.fn(() => over.has ?? true),
    say: vi.fn(async () => {}),
    count: vi.fn(() => async () => {}),
  };
  const speakerFor = vi.fn(() => speaker);
  const player = { has: vi.fn(() => over.has ?? true) };
  const prev = createVoicePreview({
    getRoute: () => route,
    profiles: () => [{ id: 'c1', settings: { voice: over.voice ?? 'mom' } }],
    effective: (v) => v,
    clipsFor: (c) => (c === 'mom' ? player : null),
    speakerFor: speakerFor as never,
    lines: LINES,
    count: COUNT,
  });
  return { prev, speaker, speakerFor };
}

const MAP: Route = { name: 'map', profileId: 'c1' };

test('voicePreview: available은 여러 번 불러도 speaker를 만들거나 cancel하지 않는다(그려질 때마다 부르는 경로)', () => {
  const s = setup(MAP);
  for (let i = 0; i < 5; i++) expect(s.prev.available()).toBe(true);
  expect(s.speakerFor).not.toHaveBeenCalled();
  expect(s.speaker.cancel).not.toHaveBeenCalled();
});

test('voicePreview: 지도에서 팩(클립 전부 있음)일 때만 available — 단계 화면·기기 음성·클립 없음은 false', () => {
  expect(setup({ name: 'step', profileId: 'c1', stepId: 's', explain: false } as Route).prev.available()).toBe(false);
  expect(setup({ name: 'profiles' } as Route).prev.available()).toBe(false);
  expect(setup(MAP, { voice: 'device' }).prev.available()).toBe(false);
  expect(setup(MAP, { has: false }).prev.available()).toBe(false);
  expect(setup({ name: 'map', profileId: 'zzz' }).prev.available()).toBe(false); // 모르는 아이
});

test('voicePreview: play는 지도에서 누를 때만 speaker를 잡고 문장 둘과 센 낱말을 읽는다', async () => {
  const s = setup(MAP);
  s.prev.play();
  expect(s.speakerFor).toHaveBeenCalledTimes(1);
  expect(s.speaker.cancel).toHaveBeenCalledTimes(1);
  expect(s.speaker.say).toHaveBeenCalledTimes(2);
  expect(s.speaker.count).toHaveBeenCalledWith(COUNT);
  const step = setup({ name: 'step', profileId: 'c1', stepId: 's', explain: false } as Route);
  step.prev.play();
  expect(step.speakerFor).not.toHaveBeenCalled();
  const none = setup(MAP, { has: false });
  none.prev.play();
  expect(none.speaker.say).not.toHaveBeenCalled();
});
