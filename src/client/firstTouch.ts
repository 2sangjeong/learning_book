// 새로고침이나 탭 복원 뒤에는 아이 고르기 터치를 거치지 않고 지도·단계 화면이 열린다. 그래도 첫 터치 안에서
// 오디오를 열도록, 문서 전체에서 첫 터치를 잡는다(iOS는 사용자 활성화 이벤트 안에서 동기로 연 것만 소리를 낸다).
// pointerdown은 터치에서는 활성화 이벤트가 아니므로 쓰지 않는다(그걸로 열면 헛되이 리스너만 떼게 된다).
const EVENTS = ['pointerup', 'touchend', 'click'] as const;

export interface FirstTouchDoc extends Pick<EventTarget, 'addEventListener' | 'removeEventListener'> {
  readonly visibilityState?: string;
}

export interface FirstTouchOptions {
  /** pageshow(persisted)를 받을 window. 없으면 visibilitychange만 본다. */
  win?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
  /** 깨어나는 순간(숨김 → 보임, 복원) 한 번 부른다. 제스처 밖이므로 진행 중인 소리를 끊는 정도만 한다. */
  onWake?: () => void;
}

/**
 * unlock(woke)이 활성화 이벤트(pointerup·touchend·click) 안에서 던지지 않고 끝나면 리스너를 떼고, 던지면 다음 터치에서 다시 시도한다.
 * 앱이 잠자기·백그라운드에서 깨어나면(visibilitychange → visible, pageshow persisted) 오디오 state와 상관없이 다시 걸고
 * "깨어남" 표시를 세운다(iOS는 running으로 보이는데도 소리가 안 나기도 한다). 표시가 선 뒤 첫 터치는 unlock(true)로 불리고,
 * 처음 설치 때의 첫 터치는 unlock(false)다. unlock이 끝나면 표시를 내린다. 돌려주는 함수로 모두 뗀다.
 */
export function installFirstTouchUnlock(doc: FirstTouchDoc, unlock: (woke: boolean) => void, opts: FirstTouchOptions = {}): () => void {
  let armed = false;
  let woke = false;
  function onTouch(): void {
    try {
      unlock(woke);
    } catch {
      return;
    }
    woke = false;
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
  function wake(): void {
    woke = true;
    arm();
    try {
      opts.onWake?.();
    } catch {
      // 소리를 끊지 못해도 다음 터치에서 오디오를 새로 연다
    }
  }
  function onVisible(): void {
    if (doc.visibilityState === 'visible') wake();
  }
  function onPageShow(e: Event): void {
    if ((e as Event & { persisted?: boolean }).persisted === true) wake();
  }
  doc.addEventListener('visibilitychange', onVisible);
  opts.win?.addEventListener('pageshow', onPageShow);
  arm();
  return () => {
    disarm();
    doc.removeEventListener('visibilitychange', onVisible);
    opts.win?.removeEventListener('pageshow', onPageShow);
  };
}
