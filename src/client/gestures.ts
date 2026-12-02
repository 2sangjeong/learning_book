type Target = Pick<Document, 'addEventListener' | 'removeEventListener'>;

/** 확대, 더블탭 확대, 길게 눌러 나오는 메뉴, 끌기 선택을 막는다. 되돌리는 함수를 돌려준다. */
export function installGestureGuards(doc: Target): () => void {
  const stop = (e: Event): void => e.preventDefault();
  const multi = (e: Event): void => {
    if ((e as TouchEvent).touches.length > 1) e.preventDefault();
  };
  const plain = ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'dblclick', 'dragstart', 'selectstart'];
  for (const t of plain) doc.addEventListener(t, stop);
  doc.addEventListener('touchmove', multi, { passive: false });
  return () => {
    for (const t of plain) doc.removeEventListener(t, stop);
    doc.removeEventListener('touchmove', multi);
  };
}
