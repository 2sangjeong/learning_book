import { expect, test, vi } from 'vitest';
import type { AudioContextLike } from '../../src/client/clipPlayer.js';
import { createVoiceHub } from '../../src/client/voiceHub.js';
import { COUNT_WORDS } from '../../src/logic/voice.js';

const audio = {
  state: 'running', destination: {}, resume: vi.fn(async () => {}), decodeAudioData: vi.fn(async () => ({ duration: 0 })),
  createBuffer: () => ({}), createBufferSource: () => ({ connect: () => {}, start: () => {}, stop: () => {}, buffer: null, onended: null }),
} as unknown as AudioContextLike;

function setup(over: { voices?: () => Promise<unknown>; index?: () => Promise<unknown> } = {}) {
  const api = {
    voices: vi.fn(over.voices ?? (async () => [{ id: 'mom', label: '엄마', clipCount: 3 }])),
    voiceIndex: vi.fn(over.index ?? (async () => ({ id: 'mom', clips: { 하나: 'aaaaaaaaaaaaaaaa.m4a' } }))),
  };
  const hub = createVoiceHub({ api: api as never, audio });
  return { api, hub };
}

test('voiceHub: 선택지는 설치된 팩 label들, 기기 음성, 끔 순서이고 이름은 설정 값에서 찾는다', async () => {
  const { hub } = setup();
  expect(hub.options()).toEqual([{ value: 'device', label: '기기 음성' }, { value: 'off', label: '끔' }]);
  await hub.refresh();
  expect(hub.options()).toEqual([{ value: 'mom', label: '엄마' }, { value: 'device', label: '기기 음성' }, { value: 'off', label: '끔' }]);
  expect(hub.labelOf('mom')).toBe('엄마');
  expect(hub.labelOf('device')).toBe('기기 음성');
  expect(hub.labelOf('off')).toBe('끔');
  expect(hub.labelOf('deleted-pack')).toBe('기기 음성'); // 지운 팩은 기기 음성으로 본다
});

test('voiceHub: /api/voices 실패는 []로 다루고 던지지 않는다', async () => {
  const { hub } = setup({ voices: () => Promise.reject(new Error('404')) });
  await expect(hub.refresh()).resolves.toBeUndefined();
  expect(hub.packs()).toEqual([]);
});

test('voiceHub: ensure는 설치된 팩의 색인을 한 번만 받아 재생기를 만들고 COUNT_WORDS를 미리 받는다, effective는 그 뒤에야 팩 id', async () => {
  const { api, hub } = setup();
  await hub.refresh();
  expect(hub.effective('mom')).toBe('device'); // 아직 색인 없음
  await Promise.all([hub.ensure('mom'), hub.ensure('mom')]);
  await hub.ensure('mom');
  expect(api.voiceIndex).toHaveBeenCalledTimes(1);
  expect(hub.effective('mom')).toBe('mom');
  expect(hub.clipsFor('mom')?.has('하나')).toBe(true);
  expect(hub.effective('off')).toBe('off');
  expect(hub.effective('device')).toBe('device');
  expect(COUNT_WORDS.length).toBe(30);
});

test('voiceHub: 설치되지 않은 팩·색인 받기 실패는 기기 음성으로(던지지 않고), 실패 뒤 다시 시도할 수 있다', async () => {
  const { api, hub } = setup({ index: () => Promise.reject(new Error('boom')) });
  await hub.refresh();
  await hub.ensure('ghost');
  expect(api.voiceIndex).not.toHaveBeenCalled();
  await hub.ensure('mom');
  expect(hub.effective('mom')).toBe('device');
  await hub.ensure('mom');
  expect(api.voiceIndex).toHaveBeenCalledTimes(2);
});

test('voiceHub: unlock은 앱 오디오를 resume한다(제스처 안에서 동기로)', () => {
  const { hub } = setup();
  hub.unlock();
  expect(audio.resume).toHaveBeenCalled();
});
