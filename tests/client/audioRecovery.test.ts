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

test('audioRecovery: 깨어난 순간에는 아무것도 끊지 않고, 첫 터치에서 reset → speaker.cancel → synth.cancel → unlock이 한 번씩', () => {
  const s = setup();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const win = new EventTarget();
  installFirstTouchUnlock(doc, s.rec.unlock, { win });
  doc.dispatchEvent(new Event('click')); // 처음 터치
  expect(s.order).toEqual(['unlock']);
  s.order.length = 0;
  doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); // 둘 다 와도 한 번만
  expect(s.order).toEqual([]); // 터치 전에는 옛 컨텍스트의 발화를 건드리지 않는다
  doc.dispatchEvent(new Event('touchend'));
  expect(s.order).toEqual(['reset', 'speaker.cancel', 'synth.cancel', 'unlock']);
  doc.dispatchEvent(new Event('touchend'));
  expect(s.order).toHaveLength(4);
});

test('audioRecovery: 현재 speaker가 없거나 reset이 없는 오디오, 던지는 cancel에도 터지지 않고 unlock은 부른다', () => {
  const unlock = vi.fn();
  const rec = createAudioRecovery({
    audio: {}, device: { cancel: () => { throw new Error('x'); } }, unlock, currentSpeaker: () => null,
  });
  expect(() => rec.unlock(true)).not.toThrow();
  expect(unlock).toHaveBeenCalledTimes(1);
  const rec2 = createAudioRecovery({
    audio: { reset: () => { throw new Error('r'); } }, device: { cancel: () => {} }, unlock, currentSpeaker: () => ({ cancel: () => { throw new Error('s'); } }),
  });
  expect(() => rec2.unlock(true)).not.toThrow();
  expect(unlock).toHaveBeenCalledTimes(2);
});
