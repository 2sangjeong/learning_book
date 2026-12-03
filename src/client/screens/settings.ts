import { button, clear, h } from '../dom.js';
import { ICONS, iconGlyph } from '../icons.js';
import { createChildForm } from './childForm.js';
import type { Ctx, Screen } from './context.js';

/** 설정(PIN 뒤): 아이 추가·이름·그림 변경, 음성 켬/끔, 조작 방식, 확인용 화면 켬/끔. */
export function settingsScreen(ctx: Ctx, profileId: string): Screen {
  let alive = true;
  const profile = ctx.profiles.find((p) => p.id === profileId) ?? ctx.profiles[0];
  clear(ctx.root);
  const main = h('main', { class: 'screen scroll', attrs: { 'data-screen': 'settings' } });
  ctx.root.append(main);

  const again = (): void => ctx.go({ name: 'settings', profileId: profile?.id ?? '' });
  const save = async <T>(fn: (token: string) => Promise<T>): Promise<void> => {
    try {
      const r = await ctx.withParent(fn);
      if (r === null || !alive) return;
      await ctx.refreshProfiles();
      render();
    } catch (e) {
      ctx.fail(e, again);
    }
  };

  const toggle = (label: string, on: boolean, onClick: () => void, id: string): HTMLElement =>
    h('div', { class: 'setting-row' }, h('span', { text: label }), button(on ? '켜짐' : '꺼짐', onClick, `choice${on ? ' selected' : ''}`, { 'data-testid': id, 'aria-pressed': String(on) }));

  function render(): void {
    clear(main);
    main.append(
      h('header', { class: 'top-bar' },
        button('← 돌아가기', () => ctx.go(profile ? { name: 'map', profileId: profile.id } : { name: 'profiles' }), 'back-button'),
        h('h1', { text: '설정' }),
      ),
    );
    if (profile !== undefined) {
      const current = ctx.profiles.find((p) => p.id === profile.id) ?? profile;
      const name = h('input', { class: 'text-input', attrs: { type: 'text', maxlength: '20', 'aria-label': '이름', 'data-testid': 'rename' } });
      name.value = current.name;
      main.append(
        h('div', { class: 'choice-row' }, ...ctx.profiles.map((p) =>
          button(`${iconGlyph(p.icon)} ${p.name}`, () => ctx.go({ name: 'settings', profileId: p.id }), `choice${p.id === current.id ? ' selected' : ''}`),
        )),
        h('section', { class: 'panel' },
          h('h2', { text: `${current.name} 설정` }),
          h('div', { class: 'setting-row' }, name, button('이름 바꾸기', () => {
            const n = name.value.trim();
            if (n !== '') void save((t) => ctx.api.updateProfile(t, current.id, { name: n }));
          }, 'choice')),
          h('div', { class: 'icon-grid' }, ...ICONS.map((i) =>
            button(i.glyph, () => void save((t) => ctx.api.updateProfile(t, current.id, { icon: i.key })), `icon-choice${i.key === current.icon ? ' selected' : ''}`, { 'aria-label': i.label }),
          )),
          toggle('음성', current.settings.voice !== 'off', () => void save(() => ctx.api.updateVoice(current.id, current.settings.voice === 'off' ? 'device' : 'off')), 'voice-toggle'),
          h('div', { class: 'setting-row' }, h('span', { text: '조작 방식' }), ...(['drag', 'tap'] as const).map((m) =>
            button(m === 'drag' ? '끌어서' : '눌러서', () => void save((t) => ctx.api.updateSettings(t, current.id, { interaction: m })), `choice${current.settings.interaction === m ? ' selected' : ''}`, { 'data-testid': `mode-${m}` }),
          )),
        ),
      );
    }
    main.append(
      h('section', { class: 'panel' },
        toggle('확인용 화면', ctx.debug.enabled(), () => {
          ctx.debug.setEnabled(!ctx.debug.enabled());
          render();
        }, 'debug-toggle'),
      ),
      h('section', { class: 'panel' },
        h('h2', { text: '아이 추가' }),
        createChildForm(async (v) => {
          await save((t) => ctx.api.createProfile(t, v));
        }),
      ),
    );
  }
  render();
  return {
    unmount: () => {
      alive = false;
    },
  };
}
