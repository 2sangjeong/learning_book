import { expect, test, vi } from 'vitest';
import { installFirstTouchUnlock, type FirstTouchDoc } from '../../src/client/firstTouch.js';

const fakeDoc = (): FirstTouchDoc & EventTarget & { visibilityState: string } => Object.assign(new EventTarget(), { visibilityState: 'visible' });
const fire = (d: EventTarget, ...types: string[]): void => types.forEach((t) => d.dispatchEvent(new Event(t)));

test('firstTouch: pointerdown만으로는 unlock도 해제도 하지 않는다(터치에서는 활성화 이벤트가 아님)', () => {
  const doc = fakeDoc();
  const unlock = vi.fn();
  installFirstTouchUnlock(doc, unlock);
  fire(doc, 'pointerdown', 'pointerdown');
  expect(unlock).not.toHaveBeenCalled();
  fire(doc, 'touchend'); // 이어지는 활성화 이벤트에서 열린다
  expect(unlock).toHaveBeenCalledTimes(1);
});

test('firstTouch: touchend·click·pointerup 안에서 unlock을 동기로 한 번 부르고 리스너를 모두 뗀다', () => {
  for (const t of ['touchend', 'click', 'pointerup']) {
    const doc = fakeDoc();
    const unlock = vi.fn();
    installFirstTouchUnlock(doc, unlock);
    doc.dispatchEvent(new Event(t)); // dispatch가 끝나기 전(같은 동기 구간)에 이미 불렸다
    expect(unlock).toHaveBeenCalledTimes(1);
    fire(doc, 'pointerup', 'touchend', 'click');
    expect(unlock).toHaveBeenCalledTimes(1);
  }
});

test('firstTouch: unlock이 던지면 리스너를 남겨 다음 터치에서 다시 시도한다, 반환 함수로 미리 뗄 수 있다', () => {
  const doc = fakeDoc();
  const unlock = vi.fn().mockImplementationOnce(() => { throw new Error('x'); });
  installFirstTouchUnlock(doc, unlock);
  fire(doc, 'click', 'click', 'click');
  expect(unlock).toHaveBeenCalledTimes(2);
  const other = fakeDoc();
  const u2 = vi.fn();
  installFirstTouchUnlock(other, u2)();
  fire(other, 'click');
  expect(u2).not.toHaveBeenCalled();
});

test('firstTouch: 백그라운드에서 돌아오면(visible) 오디오가 running이 아닐 때만 다시 건다', () => {
  const doc = fakeDoc();
  const unlock = vi.fn();
  let running = true;
  installFirstTouchUnlock(doc, unlock, () => running);
  fire(doc, 'click');
  expect(unlock).toHaveBeenCalledTimes(1);
  fire(doc, 'visibilitychange'); // running이면 다시 걸지 않는다
  fire(doc, 'click');
  expect(unlock).toHaveBeenCalledTimes(1);
  running = false; // iOS가 interrupted로 돌렸다
  doc.visibilityState = 'hidden';
  fire(doc, 'visibilitychange'); // 숨겨진 동안은 걸지 않는다
  fire(doc, 'click');
  expect(unlock).toHaveBeenCalledTimes(1);
  doc.visibilityState = 'visible';
  fire(doc, 'visibilitychange');
  fire(doc, 'touchend');
  expect(unlock).toHaveBeenCalledTimes(2);
  fire(doc, 'click'); // 다시 한 번만
  expect(unlock).toHaveBeenCalledTimes(2);
});
