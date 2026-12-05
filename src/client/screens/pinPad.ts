import { button, clear, h } from '../dom.js';

export const PIN_LENGTH = 4;
export const LOCKED_MESSAGE = '1분 뒤에 다시 해 주세요';

export interface PinPadOptions {
  title: string;
  /** 네 자리가 모이면 부른다. 틀렸으면 보여 줄 문구를, 맞았으면 null을 돌려준다. */
  onComplete(pin: string): Promise<string | null>;
  onCancel?(): void;
}

export interface PinPad {
  el: HTMLElement;
  setTitle(t: string): void;
  setMessage(m: string): void;
  reset(): void;
}

/** 3×4 고정 배치의 큰 숫자 패드. 입력은 ●로만 보인다. */
export function createPinPad(opts: PinPadOptions): PinPad {
  let digits = '';
  let busy = false;
  const title = h('div', { class: 'pin-title', text: opts.title });
  const dots = h('div', { class: 'pin-dots', attrs: { 'aria-hidden': 'true' } });
  const message = h('div', { class: 'pin-message', attrs: { role: 'status', 'aria-live': 'polite' } });

  const paintDots = (): void => {
    clear(dots);
    for (let i = 0; i < PIN_LENGTH; i++) dots.append(h('span', { class: 'pin-dot', text: i < digits.length ? '●' : '○' }));
  };

  async function push(d: string): Promise<void> {
    if (busy || digits.length >= PIN_LENGTH) return;
    digits += d;
    message.textContent = '';
    paintDots();
    if (digits.length < PIN_LENGTH) return;
    busy = true;
    let err: string | null;
    try {
      err = await opts.onComplete(digits);
    } catch {
      err = '연결이 안 돼요';
    }
    busy = false;
    digits = '';
    paintDots();
    if (err !== null) message.textContent = err;
  }

  const keys = h('div', { class: 'pin-keys' });
  for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) keys.append(button(d, () => void push(d), 'pin-key', { 'data-key': d }));
  keys.append(
    button('지움', () => {
      if (busy) return;
      digits = digits.slice(0, -1);
      paintDots();
    }, 'pin-key pin-key-small', { 'data-key': 'back' }),
  );
  keys.append(button('0', () => void push('0'), 'pin-key', { 'data-key': '0' }));
  keys.append(
    opts.onCancel
      ? button('닫기', () => opts.onCancel?.(), 'pin-key pin-key-small', { 'data-key': 'close' })
      : h('span', { class: 'pin-key pin-key-empty' }),
  );
  paintDots();
  const el = h('div', { class: 'pin-pad', attrs: { 'data-testid': 'pin-pad' } }, title, dots, message, keys);
  return {
    el,
    setTitle: (t) => {
      title.textContent = t;
    },
    setMessage: (m) => {
      message.textContent = m;
    },
    reset: () => {
      digits = '';
      paintDots();
    },
  };
}

/** 화면 위에 덮는 PIN 패드. 닫는 함수를 돌려준다. */
export function showPinOverlay(host: HTMLElement, opts: PinPadOptions): { pad: PinPad; close(): void } {
  const pad = createPinPad(opts);
  const overlay = h('div', { class: 'overlay', attrs: { 'data-testid': 'pin-overlay' } }, pad.el);
  host.append(overlay);
  return { pad, close: () => overlay.remove() };
}
