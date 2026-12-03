// 새로고침이나 탭 복원 뒤에는 아이 고르기 터치를 거치지 않고 지도·단계 화면이 열린다. 그래도 첫 터치 안에서
// 오디오를 열도록, 문서 전체에서 첫 터치를 한 번 잡는다(iOS는 제스처 안에서 동기로 연 것만 소리를 낸다).
const EVENTS = ['pointerdown', 'touchend', 'click'] as const;

/** unlock이 던지지 않고 끝나면 리스너를 모두 뗀다. 던지면 다음 터치에서 다시 시도한다. 돌려주는 함수로 미리 뗄 수 있다. */
export function installFirstTouchUnlock(doc: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>, unlock: () => void): () => void {
  const remove = (): void => {
    for (const t of EVENTS) doc.removeEventListener(t, onTouch, { capture: true });
  };
  function onTouch(): void {
    try {
      unlock();
    } catch {
      return;
    }
    remove();
  }
  for (const t of EVENTS) doc.addEventListener(t, onTouch, { capture: true });
  return remove;
}
