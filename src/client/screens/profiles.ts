import { button, clear, h } from '../dom.js';
import { iconGlyph } from '../icons.js';
import type { Ctx, Screen } from './context.js';

export function profilesScreen(ctx: Ctx): Screen {
  clear(ctx.root);
  const list = h('div', { class: 'profile-grid' });
  for (const p of ctx.profiles) {
    list.append(
      button('', () => {
        ctx.unlockSpeaker(p); // 첫 터치 안에서 오디오를 연다
        ctx.go({ name: 'map', profileId: p.id });
      }, 'profile-card', { 'data-profile': p.id }),
    );
    const card = list.lastElementChild as HTMLElement;
    card.append(h('span', { class: 'profile-icon', text: iconGlyph(p.icon) }), h('span', { class: 'profile-name', text: p.name }));
  }
  ctx.root.append(
    h('main', { class: 'screen center', attrs: { 'data-screen': 'profiles' } },
      h('h1', { text: '누가 할까요?' }),
      ctx.profiles.length === 0 ? h('p', { text: '어른이 먼저 아이를 추가해 주세요' }) : list,
      button('어른', () => ctx.openAdult(ctx.profiles[0]?.id ?? ''), 'adult-button', { 'data-testid': 'adult' }),
    ),
  );
  ctx.menuShown();
  return {};
}
