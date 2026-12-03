import { expect, test, vi } from 'vitest';
import type { ProfileInfo } from '../../src/client/api.js';
import { createSpeakerCache } from '../../src/client/speakerCache.js';
import type { Speaker } from '../../src/client/speech.js';

const profile = (id: string, voice: string): ProfileInfo => ({ id, name: id, icon: 'star', settings: { voice, interaction: 'drag' } });

function setup(resolve?: (voice: string) => string) {
  const made: Array<{ choice: string; speaker: Speaker }> = [];
  const speakerFor = createSpeakerCache((choice) => {
    const speaker: Speaker = {
      available: choice !== 'off', say: async () => {}, count: () => async () => {}, prefetch: () => {},
      cancel: vi.fn(), unlock: () => {}, lastLatencyMs: () => null, lastCacheStatus: () => null, setGaps: () => undefined, hasClips: () => false,
    };
    made.push({ choice, speaker });
    return speaker;
  }, resolve);
  return { speakerFor, made };
}

test('같은 아이·같은 목소리 설정이면 같은 말하기 도구를 쓴다', () => {
  const { speakerFor, made } = setup();
  expect(speakerFor(profile('a', 'device'))).toBe(speakerFor(profile('a', 'device')));
  expect(made).toHaveLength(1);
});

test('목소리를 바꾸면(끔·기기 음성·팩) 새로고침 없이 바로 새 설정으로 만들고, 앞 음성은 끊는다', () => {
  const { speakerFor, made } = setup();
  const device = speakerFor(profile('a', 'device'));
  const off = speakerFor(profile('a', 'off'));
  expect(off).not.toBe(device);
  expect(made.map((m) => m.choice)).toEqual(['device', 'off']);
  expect(device.cancel).toHaveBeenCalledTimes(1);
  const pack = speakerFor(profile('a', 'mom'));
  expect(pack).not.toBe(off);
  expect(made.map((m) => m.choice)).toEqual(['device', 'off', 'mom']);
  expect(off.cancel).toHaveBeenCalledTimes(1);
});

test('다른 아이로 바뀌면 새로 만든다', () => {
  const { speakerFor, made } = setup();
  speakerFor(profile('a', 'device'));
  speakerFor(profile('b', 'device'));
  expect(made).toHaveLength(2);
});

test('resolve가 돌려준 값으로 구분한다: 색인을 아직 못 받은 팩은 device로 만들고, 받은 뒤에는 팩으로 다시 만든다', () => {
  let loaded = false;
  const { speakerFor, made } = setup((v) => (v === 'mom' && !loaded ? 'device' : v));
  const before = speakerFor(profile('a', 'mom'));
  expect(made.map((m) => m.choice)).toEqual(['device']);
  expect(speakerFor(profile('a', 'mom'))).toBe(before);
  loaded = true;
  const after = speakerFor(profile('a', 'mom'));
  expect(after).not.toBe(before);
  expect(made.map((m) => m.choice)).toEqual(['device', 'mom']);
});
