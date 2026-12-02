import { button, clear, h } from '../dom.js';
import { iconGlyph } from '../icons.js';
import { mapModel, resumeTarget } from '../mapModel.js';
import type { Ctx, Screen } from './context.js';

/** 길 지도: 4권. 단계 동그라미는 채움/빈칸뿐이고 움직임도 소리도 없다. */
export function mapScreen(ctx: Ctx, profileId: string): Screen {
  let alive = true;
  const profile = ctx.profiles.find((p) => p.id === profileId);
  if (profile === undefined) {
    ctx.go({ name: 'profiles' });
    return {};
  }
  clear(ctx.root);

  void (async () => {
    try {
      const progress = await ctx.api.progress(profileId);
      if (!alive) return;
      const books = h('div', { class: 'books' });
      for (const r of mapModel(ctx.content, progress)) {
        const dots = h('div', { class: 'dots' });
        for (const s of r.steps) {
          dots.append(h('span', { class: `dot${s.state === 'complete' ? ' filled' : ''}`, attrs: { 'data-step': s.id, 'data-state': s.state } }));
        }
        books.append(
          h('section', { class: `book${r.available ? '' : ' dim'}`, attrs: { 'data-book': r.bookId, 'data-available': String(r.available) } },
            h('div', { class: 'book-icon', text: r.icon }),
            h('div', { class: 'book-title', text: r.title }),
            r.available ? dots : h('div', { class: 'soon', text: '곧 열려요' }),
            r.stamp ? h('div', { class: 'stamp', text: '완료' }) : null,
          ),
        );
      }
      const target = resumeTarget(ctx.content, progress, profile.settings.interaction);
      const resume = button('이어서 하기', () => {
        if (target !== null) ctx.go({ name: 'step', profileId, stepId: target.stepId, explain: target.mode === 'explain' });
      }, 'big-button', { 'data-testid': 'resume' });
      resume.disabled = target === null;
      ctx.root.append(
        h('main', { class: 'screen', attrs: { 'data-screen': 'map' } },
          h('header', { class: 'top-bar' },
            button('← 다른 아이', () => ctx.go({ name: 'profiles' }), 'back-button'),
            h('div', { class: 'who' }, h('span', { text: iconGlyph(profile.icon) }), h('span', { text: profile.name })),
            button('어른', () => ctx.openAdult(profileId), 'adult-button', { 'data-testid': 'adult' }),
          ),
          books,
          target === null ? h('p', { class: 'hint', text: '다음 길이 곧 열려요' }) : null,
          resume,
        ),
      );
      ctx.menuShown();
    } catch (e) {
      ctx.fail(e, () => ctx.go({ name: 'map', profileId }));
    }
  })();

  return {
    unmount: () => {
      alive = false;
    },
  };
}
