import { AuthExpiredError } from '../api.js';
import { button, clear, h } from '../dom.js';
import { iconGlyph } from '../icons.js';
import { newId } from '../ids.js';
import { mapModel, pendingBookCard, resumeTarget } from '../mapModel.js';
import type { Ctx, Screen } from './context.js';
import { createVoicePicker } from './voicePicker.js';

/**
 * 권을 끝낸 뒤 처음 지도에 왔을 때 딱 한 번 조용한 카드(도장 + 조형물)를 보인다. 보인 적이 있는지는 서버의
 * book_complete 이벤트로 안다(다른 기기에서도, 새로고침해도 다시 뜨지 않는다). 확인하지 못하면 보이지 않는다.
 */
async function showBookCard(ctx: Ctx, profileId: string, regions: ReturnType<typeof mapModel>, alive: () => boolean): Promise<void> {
  if (!regions.some((r) => r.stamp)) return;
  const { bookIds } = await ctx.api.achievements(profileId).catch(() => ({ bookIds: null }));
  if (bookIds === null || !alive()) return;
  const bookId = pendingBookCard(regions, bookIds);
  const region = regions.find((r) => r.bookId === bookId);
  if (region === undefined || region.sculpture === null) return;
  const last = ctx.content.books.find((b) => b.id === region.bookId)?.steps.at(-1);
  if (last === undefined) return;
  ctx.outbox.push({ eventId: newId(), ts: new Date().toISOString(), device: ctx.device, stepId: last.id, type: 'book_complete', bookId: region.bookId }, profileId);
  const card = h('div', { class: 'overlay', attrs: { 'data-testid': 'book-card', role: 'dialog', 'aria-label': region.title } },
    h('div', { class: 'panel center book-card' },
      h('img', { class: 'card-stamp', attrs: { src: '/stamp.svg', alt: '완료' } }),
      h('img', { class: 'card-sculpture', attrs: { src: region.sculpture, alt: '' } }),
      h('h2', { text: region.title }),
      button('지도로', () => card.remove(), 'big-button', { 'data-testid': 'book-card-close' }),
    ),
  );
  ctx.root.append(card);
}

/** "이어서 하기"가 목소리 저장을 기다리는 최대 시간(ms). 연결이 느려도 아이가 오래 멈춰 있지 않게 한다(main.ts의 ENSURE_MS와 같은 값). */
export const RESUME_WAIT_MS = 1500;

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
            r.stamp ? h('img', { class: 'stamp', attrs: { src: '/stamp.svg', alt: '완료', 'data-testid': 'stamp' } }) : null,
            r.sculpture === null ? null : h('img', { class: 'sculpture', attrs: { src: r.sculpture, alt: '', 'data-testid': 'sculpture' } }),
          ),
        );
      }
      // 목소리 저장·적용이 끝나기 전에 "이어서 하기"를 눌러도 고른 목소리로 시작하도록, 진행 중인 저장을 기다린다.
      let voiceChange: Promise<void> = Promise.resolve();
      const current = (): string => ctx.profiles.find((p) => p.id === profileId)?.settings.voice ?? profile.settings.voice;
      const picker = createVoicePicker({
        options: () => ctx.voices.options(),
        current,
        labelOf: (v) => ctx.voices.labelOf(v),
        onPick: (value) => {
          ctx.unlockVoice(value); // 터치 안에서 동기로: 앱 오디오와 기기 음성을 연다
          voiceChange = voiceChange.then(async () => {
            try {
              await ctx.api.updateVoice(profileId, value);
              await ctx.voices.ensure(value);
              await ctx.refreshProfiles();
              if (!alive) return;
              picker.setStatus('');
              picker.refresh();
            } catch (e) {
              if (e instanceof AuthExpiredError) ctx.gate.trip();
              else if (alive) picker.setStatus('목소리가 바뀌지 않았어요');
            }
          });
        },
      });
      const target = resumeTarget(ctx.content, progress, profile.settings.interaction);
      const resume = button('이어서 하기', () => {
        if (target === null) return;
        void Promise.race([voiceChange, new Promise<void>((r) => setTimeout(r, RESUME_WAIT_MS))]).then(() => {
          if (alive) ctx.go({ name: 'step', profileId, stepId: target.stepId, explain: target.mode === 'explain' });
        });
      }, 'big-button', { 'data-testid': 'resume' });
      resume.disabled = target === null;
      ctx.root.append(
        h('main', { class: 'screen', attrs: { 'data-screen': 'map' } },
          h('header', { class: 'top-bar' },
            button('← 다른 아이', () => ctx.go({ name: 'profiles' }), 'back-button'),
            h('div', { class: 'who' }, h('span', { text: iconGlyph(profile.icon) }), h('span', { text: profile.name })),
            button('어른', () => ctx.openAdult(profileId), 'adult-button', { 'data-testid': 'adult' }),
          ),
          picker.el,
          books,
          target === null ? h('p', { class: 'hint', text: '다음 길이 곧 열려요' }) : null,
          resume,
        ),
      );
      ctx.menuShown();
      await showBookCard(ctx, profileId, mapModel(ctx.content, progress), () => alive);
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
