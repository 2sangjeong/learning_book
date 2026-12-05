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

test('firstTouch: 깨어남(visible)은 오디오가 running처럼 보여도 다시 걸고, 숨겨진 동안은 걸지 않는다', () => {
  const doc = fakeDoc();
  const unlock = vi.fn();
  installFirstTouchUnlock(doc, unlock);
  fire(doc, 'click');
  expect(unlock).toHaveBeenCalledTimes(1);
  fire(doc, 'click'); // 깨어나지 않았으면 다시 걸지 않는다
  expect(unlock).toHaveBeenCalledTimes(1);
  doc.visibilityState = 'hidden';
  fire(doc, 'visibilitychange');
  fire(doc, 'click');
  expect(unlock).toHaveBeenCalledTimes(1);
  doc.visibilityState = 'visible';
  fire(doc, 'visibilitychange');
  fire(doc, 'touchend');
  expect(unlock).toHaveBeenCalledTimes(2);
  fire(doc, 'click'); // 다시 한 번만
  expect(unlock).toHaveBeenCalledTimes(2);
});

test('firstTouch: 처음 설치 때 첫 터치는 woke=false(reset 없음), 깨어난 뒤 첫 터치는 woke=true이고 그 뒤에는 표시가 내려간다', () => {
  const doc = fakeDoc();
  const win = new EventTarget();
  const calls: boolean[] = [];
  installFirstTouchUnlock(doc, (woke) => calls.push(woke), { win });
  fire(doc, 'click');
  expect(calls).toEqual([false]);
  fire(win, 'pageshow'); // persisted가 아니면 깨어남이 아니다
  fire(doc, 'click');
  expect(calls).toEqual([false]);
  win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  fire(doc, 'pointerup');
  expect(calls).toEqual([false, true]);
  fire(doc, 'visibilitychange'); // 보이는 상태: 또 깨어남
  fire(doc, 'click');
  expect(calls).toEqual([false, true, true]);
  fire(doc, 'click');
  expect(calls).toEqual([false, true, true]);
});

test('firstTouch: 깨어나는 순간 onWake가 한 번 불리고(숨김 상태에서는 안 불림), 반환 함수로 pageshow도 뗀다', () => {
  const doc = fakeDoc();
  const win = new EventTarget();
  const onWake = vi.fn();
  const off = installFirstTouchUnlock(doc, vi.fn(), { win, onWake });
  doc.visibilityState = 'hidden';
  fire(doc, 'visibilitychange');
  expect(onWake).not.toHaveBeenCalled();
  doc.visibilityState = 'visible';
  fire(doc, 'visibilitychange');
  expect(onWake).toHaveBeenCalledTimes(1);
  win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  expect(onWake).toHaveBeenCalledTimes(2);
  off();
  win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  fire(doc, 'visibilitychange');
  expect(onWake).toHaveBeenCalledTimes(2);
});

test('firstTouch: 깨어난 뒤 unlock이 던지면 다음 터치에서 woke=true로 다시 시도한다', () => {
  const doc = fakeDoc();
  const calls: boolean[] = [];
  installFirstTouchUnlock(doc, (woke) => { calls.push(woke); if (calls.length === 2) throw new Error('x'); });
  fire(doc, 'click'); // 처음
  fire(doc, 'visibilitychange');
  fire(doc, 'click'); // 던짐
  fire(doc, 'click');
  expect(calls).toEqual([false, true, true]);
  fire(doc, 'click');
  expect(calls).toHaveLength(3);
});
