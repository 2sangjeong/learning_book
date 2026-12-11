import { AuthExpiredError } from '../api.js';
import { button, clear, h } from '../dom.js';
import { iconGlyph } from '../icons.js';
import { newId } from '../ids.js';
import { type DotAction, dotAction, mapModel, PEEK_NEEDS_PIN, pendingBookCard, resumeTarget } from '../mapModel.js';
import { grantPeek } from '../peekGrant.js';
import type { Route } from '../router.js';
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

/** 길 지도: 4권. 단계 동그라미는 번호가 적힌 누르는 버튼(끝냄=채움, 지금=굵은 테두리, 잠김=흐림)이고 움직임도 소리도 없다. */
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
      // 목소리 저장·적용이 끝나기 전에 단계를 골라도 고른 목소리로 시작하도록, 진행 중인 저장을 기다린다.
      let voiceChange: Promise<void> = Promise.resolve();
      // before는 이동 직전(지도가 아직 살아 있을 때)에만 부른다: 기다리는 사이 지도를 떠나면 허가도 만들지 않는다. 지도 unmount에서 지우면 render가 단계 화면을 만들기 전에 지워 버리므로 그렇게 하지 않는다.
      const enter = (route: Route, before?: () => void): void => {
        void Promise.race([voiceChange, new Promise<void>((r) => setTimeout(r, RESUME_WAIT_MS))]).then(() => {
          if (!alive) return;
          before?.();
          ctx.go(route);
        });
      };
      const titleOf = (id: string): string => ctx.content.books.flatMap((b) => b.steps).find((s) => s.id === id)?.title ?? id;
      let picking = false; // PIN 패드가 열려 있는 동안 다시 누르지 않는다
      const pick = (stepId: string, action: DotAction): void => {
        if (action === 'play') enter({ name: 'step', profileId, stepId, explain: false, mode: 'normal' });
        else if (action === 'explain') enter({ name: 'step', profileId, stepId, explain: true, mode: 'normal' });
        else if (action === 'review') enter({ name: 'step', profileId, stepId, explain: false, mode: 'review' });
        else if (action === 'peek' && !PEEK_NEEDS_PIN) enter({ name: 'step', profileId, stepId, explain: false, mode: 'peek' });
        else if (action === 'peek' && !picking) {
          picking = true;
          void ctx.requireParent().then((token) => {
            picking = false;
            if (token === null || !alive) return; // 패드를 닫으면 지도에 그대로 남는다
            enter({ name: 'step', profileId, stepId, explain: false, mode: 'peek' }, () => grantPeek(profileId, stepId));
          }, () => {
            picking = false;
          });
        }
      };
      const books = h('div', { class: 'books' });
      for (const r of mapModel(ctx.content, progress)) {
        const dots = h('div', { class: 'dots' });
        for (const [i, s] of r.steps.entries()) {
          const title = titleOf(s.id);
          const action = dotAction(s.state, r.available);
          dots.append(h('button', {
            class: `dot${s.state === 'complete' ? ' filled' : ''}`,
            attrs: { type: 'button', 'data-step': s.id, 'data-state': s.state, 'aria-label': title },
            on: { click: () => pick(s.id, action) },
          },
            h('span', { class: 'dot-num', text: String(i + 1) }),
            h('span', { class: 'dot-title', text: title }),
          ));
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
        enter({ name: 'step', profileId, stepId: target.stepId, explain: target.mode === 'explain', mode: 'normal' });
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
          h('p', { class: 'hint pick-hint', text: '번호를 누르면 그 단계로 가요', attrs: { 'data-testid': 'pick-hint' } }),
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
