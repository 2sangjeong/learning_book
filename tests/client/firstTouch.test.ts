import { expect, test, vi } from 'vitest';
import { installFirstTouchUnlock } from '../../src/client/firstTouch.js';

test('firstTouch: 첫 터치(pointerdown) 안에서 unlock을 동기로 한 번 부르고 리스너를 모두 뗀다', () => {
  const doc = new EventTarget();
  const unlock = vi.fn();
  installFirstTouchUnlock(doc, unlock);
  expect(unlock).not.toHaveBeenCalled();
  doc.dispatchEvent(new Event('pointerdown')); // dispatch가 끝나기 전(같은 동기 구간)에 이미 불렸다
  expect(unlock).toHaveBeenCalledTimes(1);
  for (const t of ['pointerdown', 'touchend', 'click']) doc.dispatchEvent(new Event(t));
  expect(unlock).toHaveBeenCalledTimes(1);
});

test('firstTouch: touchend·click으로도 열린다(pointerdown이 없는 환경)', () => {
  for (const t of ['touchend', 'click']) {
    const doc = new EventTarget();
    const unlock = vi.fn();
    installFirstTouchUnlock(doc, unlock);
    doc.dispatchEvent(new Event(t));
    expect(unlock).toHaveBeenCalledTimes(1);
  }
});

test('firstTouch: unlock이 던지면 리스너를 남겨 다음 터치에서 다시 시도한다, 반환 함수로 미리 뗄 수 있다', () => {
  const doc = new EventTarget();
  const unlock = vi.fn().mockImplementationOnce(() => { throw new Error('x'); });
  installFirstTouchUnlock(doc, unlock);
  doc.dispatchEvent(new Event('pointerdown'));
  doc.dispatchEvent(new Event('pointerdown'));
  expect(unlock).toHaveBeenCalledTimes(2);
  doc.dispatchEvent(new Event('pointerdown'));
  expect(unlock).toHaveBeenCalledTimes(2);
  const other = new EventTarget();
  const u2 = vi.fn();
  installFirstTouchUnlock(other, u2)();
  other.dispatchEvent(new Event('click'));
  expect(u2).not.toHaveBeenCalled();
});
