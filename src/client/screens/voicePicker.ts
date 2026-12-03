// 지도 화면의 목소리 고르기(T24). "🔊 <지금 목소리>" 버튼을 누르면 선택지 줄이 열린다. PIN 없음, 애니메이션·효과음 없음.
import { button, h } from '../dom.js';
import type { VoiceOption } from '../voiceHub.js';

export interface VoicePicker {
  el: HTMLElement;
  /** 선택한 목소리·선택지가 바뀐 뒤 버튼 이름과 표시를 다시 맞춘다. 선택지 줄은 닫는다. */
  refresh(): void;
  /** 안내 문구(바뀌지 않았을 때). 빈 문자열이면 지운다. */
  setStatus(text: string): void;
}

export function createVoicePicker(deps: {
  options(): VoiceOption[];
  /** 지금 설정된 값('off' | 'device' | 팩 id) */
  current(): string;
  /** 지금 값의 이름 */
  labelOf(value: string): string;
  /** 터치 안에서 동기로 불린다. 값을 서버에 저장하고 말하기 도구를 바꾸는 일은 부르는 쪽이 한다. */
  onPick(value: string): void;
}): VoicePicker {
  const status = h('p', { class: 'hint', attrs: { role: 'status', 'data-testid': 'voice-status' } });
  const row = h('div', { class: 'choice-row voice-options', attrs: { 'data-testid': 'voice-options', role: 'group', 'aria-label': '목소리' } });
  row.hidden = true;
  const toggle = button('', () => {
    row.hidden = !row.hidden;
    toggle.setAttribute('aria-expanded', String(!row.hidden));
  }, 'choice voice-button', { 'data-testid': 'voice-button', 'aria-expanded': 'false', 'aria-haspopup': 'true' });

  const paint = (): void => {
    const current = deps.current();
    toggle.textContent = `🔊 ${deps.labelOf(current)}`;
    row.replaceChildren(
      ...deps.options().map((o) =>
        button(o.label, () => deps.onPick(o.value), `choice${o.value === current ? ' selected' : ''}`, {
          'data-voice': o.value,
          'aria-pressed': String(o.value === current),
        }),
      ),
    );
  };
  paint();

  return {
    el: h('div', { class: 'voice-picker', attrs: { 'data-testid': 'voice-picker' } }, toggle, row, status),
    refresh(): void {
      paint();
      row.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    },
    setStatus(text): void {
      status.textContent = text;
    },
  };
}
