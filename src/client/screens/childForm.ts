import { button, h } from '../dom.js';
import { AGE_BANDS, ICONS, type AgeBand } from '../icons.js';
import type { ProfileDefaults } from '../api.js';

export interface ChildFormValue {
  name: string;
  icon: string;
  defaults: ProfileDefaults;
}

/** 아이 추가 폼: 이름, 그림 아이콘, 나이대(조작 방식의 기본값). 목소리는 묻지 않는다(기본 기기 음성, 지도에서 고른다). */
export function createChildForm(onSubmit: (v: ChildFormValue) => void | Promise<void>, submitLabel = '추가'): HTMLElement {
  let icon = ICONS[0]!.key;
  let band: AgeBand = AGE_BANDS[1] as AgeBand;
  const name = h('input', { class: 'text-input', attrs: { type: 'text', maxlength: '20', placeholder: '이름', 'aria-label': '이름', 'data-testid': 'child-name' } });
  const error = h('div', { class: 'form-error', attrs: { role: 'status' } });

  const iconButtons = ICONS.map((i) =>
    button(i.glyph, () => {
      icon = i.key;
      iconButtons.forEach((b) => b.classList.toggle('selected', b === btn(i.key)));
    }, 'icon-choice', { 'aria-label': i.label, 'data-icon': i.key }),
  );
  const btn = (key: string): HTMLButtonElement | undefined => iconButtons.find((b) => b.dataset['icon'] === key);
  btn(icon)?.classList.add('selected');

  const bandButtons = AGE_BANDS.map((b) =>
    button(b.label, () => {
      band = b;
      bandButtons.forEach((x) => x.classList.toggle('selected', x.dataset['band'] === b.key));
    }, 'choice', { 'data-band': b.key }),
  );
  bandButtons.find((x) => x.dataset['band'] === band.key)?.classList.add('selected');

  const submit = button(submitLabel, () => {
    const n = name.value.trim();
    if (n === '') {
      error.textContent = '이름을 적어 주세요';
      return;
    }
    error.textContent = '';
    submit.disabled = true;
    void Promise.resolve(onSubmit({ name: n, icon, defaults: { ...band.defaults } })).finally(() => {
      submit.disabled = false;
    });
  }, 'big-button', { 'data-testid': 'child-submit' });

  return h('div', { class: 'child-form' },
    h('label', { class: 'field' }, h('span', { text: '이름' }), name),
    h('div', { class: 'field' }, h('span', { text: '그림' }), h('div', { class: 'icon-grid' }, ...iconButtons)),
    h('div', { class: 'field' }, h('span', { text: '나이' }), h('div', { class: 'choice-row' }, ...bandButtons)),
    error,
    submit,
  );
}
