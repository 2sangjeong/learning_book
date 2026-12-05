import { expect, test, vi } from 'vitest';
import { createAudioRecovery } from '../../src/client/audioRecovery.js';
import { installFirstTouchUnlock } from '../../src/client/firstTouch.js';

function setup() {
  const order: string[] = [];
  const speaker = { cancel: vi.fn(() => order.push('speaker.cancel')) };
  const audio = { reset: vi.fn(() => order.push('reset')) };
  const device = { cancel: vi.fn(() => order.push('synth.cancel')) };
  const unlock = vi.fn(() => order.push('unlock'));
  const rec = createAudioRecovery({ audio, device, unlock, currentSpeaker: () => speaker });
  return { order, speaker, audio, device, unlock, rec };
}

test('audioRecovery: 처음 열 때 첫 터치는 unlock만(reset·cancel 없음)', () => {
  const s = setup();
  s.rec.unlock(false);
  expect(s.order).toEqual(['unlock']);
});

test('audioRecovery: 깨어남 → 터치는 reset 1, synth.cancel 1, unlock 1 순서이고 깨어날 때 진행 중 발화를 cancel한다', () => {
  const s = setup();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  installFirstTouchUnlock(doc, s.rec.unlock, { onWake: s.rec.onWake });
  doc.dispatchEvent(new Event('click')); // 처음 터치
  expect(s.order).toEqual(['unlock']);
  s.order.length = 0;
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(s.order).toEqual(['speaker.cancel']);
  s.order.length = 0;
  doc.dispatchEvent(new Event('touchend'));
  expect(s.order).toEqual(['reset', 'synth.cancel', 'unlock']);
  doc.dispatchEvent(new Event('touchend'));
  expect(s.order).toHaveLength(3);
});

test('audioRecovery: 현재 speaker가 없거나 reset이 없는 오디오, 던지는 cancel에도 터지지 않고 unlock은 부른다', () => {
  const unlock = vi.fn();
  const rec = createAudioRecovery({
    audio: {}, device: { cancel: () => { throw new Error('x'); } }, unlock, currentSpeaker: () => null,
  });
  expect(() => rec.onWake()).not.toThrow();
  expect(() => rec.unlock(true)).not.toThrow();
  expect(unlock).toHaveBeenCalledTimes(1);
});
