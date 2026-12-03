// 새로고침이나 탭 복원 뒤에는 아이 고르기 터치를 거치지 않고 지도·단계 화면이 열린다. 그래도 첫 터치 안에서
// 오디오를 열도록, 문서 전체에서 첫 터치를 잡는다(iOS는 사용자 활성화 이벤트 안에서 동기로 연 것만 소리를 낸다).
// pointerdown은 터치에서는 활성화 이벤트가 아니므로 쓰지 않는다(그걸로 열면 헛되이 리스너만 떼게 된다).
const EVENTS = ['pointerup', 'touchend', 'click'] as const;

export interface FirstTouchDoc extends Pick<EventTarget, 'addEventListener' | 'removeEventListener'> {
  readonly visibilityState?: string;
}

/**
 * unlock이 활성화 이벤트(pointerup·touchend·click) 안에서 던지지 않고 끝나면 리스너를 떼고, 던지면 다음 터치에서 다시 시도한다.
 * 앱이 백그라운드에서 돌아오면(visibilitychange → visible) 오디오가 running이 아닐 때 다시 건다(iOS는 interrupted로 돌린다).
 * 돌려주는 함수로 모두 뗀다.
 */
export function installFirstTouchUnlock(doc: FirstTouchDoc, unlock: () => void, isRunning: () => boolean = () => false): () => void {
  let armed = false;
  function onTouch(): void {
    try {
      unlock();
    } catch {
      return;
    }
    disarm();
  }
  function arm(): void {
    if (armed) return;
    armed = true;
    for (const t of EVENTS) doc.addEventListener(t, onTouch, { capture: true });
  }
  function disarm(): void {
    if (!armed) return;
    armed = false;
    for (const t of EVENTS) doc.removeEventListener(t, onTouch, { capture: true });
  }
  function onVisible(): void {
    if (doc.visibilityState === 'visible' && !isRunning()) arm();
  }
  doc.addEventListener('visibilitychange', onVisible);
  arm();
  return () => {
    disarm();
    doc.removeEventListener('visibilitychange', onVisible);
  };
}
