import { button, clear, h } from '../dom.js';
import type { AuthGateView } from '../authGate.js';

/** 로그인이 끝났을 때의 전체 화면. 열려 있던 것을 모두 덮는다. */
export function showAuthExpired(host: HTMLElement, v: AuthGateView): void {
  clear(host);
  host.append(
    h('main', { class: 'screen center auth-expired', attrs: { 'data-screen': 'auth-expired' } },
      h('h1', { text: v.title }),
      h('p', { text: v.detail }),
      button(v.buttonLabel, v.onButton, 'big-button'),
    ),
  );
}
