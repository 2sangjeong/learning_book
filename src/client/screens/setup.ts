// 처음 실행: PIN 정하기(두 번) → 아이 추가 → 아이 선택. PIN은 있는데 아이가 없으면 PIN 확인 후 아이 추가.
import { ApiError } from '../api.js';
import { clear, h } from '../dom.js';
import { createChildForm } from './childForm.js';
import { createPinPad } from './pinPad.js';
import type { Ctx, Screen } from './context.js';

export function setupScreen(ctx: Ctx): Screen {
  let alive = true;
  const host = h('main', { class: 'screen center', attrs: { 'data-screen': 'setup' } });
  clear(ctx.root);
  ctx.root.append(host);
  ctx.menuShown();

  function addChild(): void {
    clear(host);
    host.append(
      h('h1', { text: '아이를 추가해요' }),
      createChildForm(async (v) => {
        const r = await ctx.withParent((token) => ctx.api.createProfile(token, v));
        if (r === null || !alive) return;
        await ctx.refreshProfiles();
        ctx.go({ name: 'profiles' });
      }, '추가하기'),
    );
  }

  function choosePin(): void {
    let first: string | null = null;
    const pad = createPinPad({
      title: '어른 PIN 네 자리를 정해 주세요',
      onComplete: async (pin) => {
        if (first === null) {
          first = pin;
          pad.setTitle('한 번 더 눌러 주세요');
          return null;
        }
        if (first !== pin) {
          first = null;
          pad.setTitle('어른 PIN 네 자리를 정해 주세요');
          return '두 번이 달랐어요. 처음부터 다시 해 주세요';
        }
        try {
          await ctx.api.pinSetup(pin);
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            first = null;
            ctx.go({ name: 'setup' });
            return null;
          }
          throw e;
        }
        const r = await ctx.api.pinVerify(pin);
        ctx.adoptParentToken(r.token, r.expiresInSec);
        if (alive) addChild();
        return null;
      },
    });
    clear(host);
    host.append(pad.el);
  }

  void (async () => {
    try {
      const status = await ctx.api.pinStatus();
      if (!alive) return;
      if (!status.set) return choosePin();
      if (ctx.profiles.length > 0) return ctx.go({ name: 'profiles' });
      const token = await ctx.requireParent();
      if (!alive) return;
      if (token === null) return ctx.go({ name: 'profiles' });
      addChild();
    } catch (e) {
      ctx.fail(e, () => ctx.go({ name: 'setup' }));
    }
  })();

  return {
    unmount: () => {
      alive = false;
    },
  };
}
