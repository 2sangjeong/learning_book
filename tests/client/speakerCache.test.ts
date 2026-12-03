import { expect, test, vi } from 'vitest';
import type { ProfileInfo } from '../../src/client/api.js';
import { createSpeakerCache } from '../../src/client/speakerCache.js';
import type { Speaker } from '../../src/client/speech.js';

const profile = (id: string, voice: boolean): ProfileInfo => ({ id, name: id, icon: 'star', settings: { voice: voice ? 'device' : 'off', interaction: 'drag' } });

function setup() {
  const made: Array<{ enabled: boolean; speaker: Speaker }> = [];
  const speakerFor = createSpeakerCache((enabled) => {
    const speaker: Speaker = { available: enabled, say: async () => {}, cancel: vi.fn(), unlock: () => {} };
    made.push({ enabled, speaker });
    return speaker;
  });
  return { speakerFor, made };
}

test('같은 아이·같은 음성 설정이면 같은 말하기 도구를 쓴다', () => {
  const { speakerFor, made } = setup();
  expect(speakerFor(profile('a', true))).toBe(speakerFor(profile('a', true)));
  expect(made).toHaveLength(1);
});

test('설정에서 음성을 끄면(켜면) 새로고침 없이 바로 새 설정으로 만들고, 앞 음성은 끊는다', () => {
  const { speakerFor, made } = setup();
  const on = speakerFor(profile('a', true));
  const off = speakerFor(profile('a', false));
  expect(off).not.toBe(on);
  expect(made.map((m) => m.enabled)).toEqual([true, false]);
  expect(on.cancel).toHaveBeenCalledTimes(1);
  expect(speakerFor(profile('a', true))).not.toBe(off);
  expect(made).toHaveLength(3);
});

test('다른 아이로 바뀌면 새로 만든다', () => {
  const { speakerFor, made } = setup();
  speakerFor(profile('a', true));
  speakerFor(profile('b', true));
  expect(made).toHaveLength(2);
});
