import { activities } from '../../logic/activities/index.js';
import { createGenerator } from '../../logic/generators/index.js';
import { createRng } from '../../logic/rng.js';
import type { Answer } from '../../logic/problem.js';
import { ApiError } from '../api.js';
import { button, clear, h } from '../dom.js';
import type { ChoiceSpec } from '../choiceSpec.js';
import { createStepController } from '../stepController.js';
import { nullStage } from '../view3d/placeholderView.js';
import type { Ctx, Screen } from './context.js';

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] as number;
}

/** 숫자 카드를 그린다. 두 줄(막대·낱개)은 한 장씩 고르고 둘 다 고르면 답이 된다. */
function renderChoices(host: HTMLElement, spec: ChoiceSpec | null, answer: (v: Answer) => void): void {
  clear(host);
  if (spec === null) return;
  const card = (label: string, onClick: () => void, extra = ''): HTMLButtonElement => button(label, onClick, `card ${extra}`.trim());
  if (spec.kind === 'number') {
    for (const n of spec.choices) host.append(card(String(n), () => answer(n)));
  } else if (spec.kind === 'side') {
    host.append(card('왼쪽', () => answer('left')), card('오른쪽', () => answer('right')));
  } else {
    let tens: number | null = null;
    let ones: number | null = null;
    const rows = [
      { label: '막대', values: spec.tens, set: (n: number) => (tens = n) },
      { label: '낱개', values: spec.ones, set: (n: number) => (ones = n) },
    ];
    for (const r of rows) {
      const row = h('div', { class: 'card-row' }, h('span', { class: 'card-label', text: r.label }));
      const cards = r.values.map((n) =>
        card(String(n), () => {
          r.set(n);
          cards.forEach((c) => c.classList.toggle('selected', c.textContent === String(n)));
          if (tens !== null && ones !== null) answer({ tens, ones });
        }),
      );
      row.append(...cards);
      host.append(row);
    }
  }
}

export function stepScreen(ctx: Ctx, profileId: string, stepId: string, explain: boolean): Screen {
  const profile = ctx.profiles.find((p) => p.id === profileId);
  const step = ctx.content.books.flatMap((b) => b.steps).find((s) => s.id === stepId);
  if (profile === undefined || step === undefined) {
    ctx.go({ name: 'profiles' });
    return {};
  }
  clear(ctx.root);
  const toMap = (): void => ctx.go({ name: 'map', profileId });
  const activity = activities[step.activity];
  if (activity === undefined) {
    ctx.root.append(
      h('main', { class: 'screen center', attrs: { 'data-screen': 'step' } }, h('h1', { text: '곧 열려요' }), button('지도로', toMap, 'big-button')),
    );
    return {};
  }

  const bubble = h('div', { class: 'bubble', attrs: { role: 'status', 'aria-live': 'polite', 'data-testid': 'bubble' } });
  const stageEl = h('div', { class: 'stage' });
  const cards = h('div', { class: 'cards', attrs: { 'data-testid': 'cards' } });
  const bottom = h('div', { class: 'bottom-bar' });
  ctx.root.append(
    h('main', { class: 'screen step-screen', attrs: { 'data-screen': 'step', 'data-explain': String(explain) } },
      h('header', { class: 'top-bar' }, button('← 지도', toMap, 'back-button'), h('div', { class: 'step-title', text: step.title })),
      bubble,
      stageEl,
      cards,
      bottom,
    ),
  );

  const view = ctx.makeView(stageEl);
  view.mount(nullStage);
  const speaker = ctx.speakerFor(profile);
  const ctl = createStepController({
    step,
    activity,
    generator: createGenerator(step, createRng(randomSeed())),
    view,
    speaker,
    outbox: ctx.outbox,
    api: ctx.api,
    profileId,
    device: ctx.device,
    now: () => Date.now(),
    interaction: profile.settings.interaction,
    explain,
    ui: {
      setLine: (l) => {
        bubble.textContent = l.display;
      },
      setChoices: (spec) => renderChoices(cards, spec, (v) => ctl.answer(v)),
      requestExplain: () => ctx.go({ name: 'step', profileId, stepId, explain: true }),
      onStepDone: toMap,
      onAuthExpired: () => ctx.gate.trip(),
    },
  });
  ctx.debug.bindStep(ctl);

  if (explain) {
    bubble.textContent = '블록을 움직이면서 설명해 볼까?';
    bottom.append(
      button('이해했어요', () => {
        void (async () => {
          try {
            await ctx.withParent((token) => ctx.api.confirm(token, profileId, stepId));
          } catch (e) {
            if (!(e instanceof ApiError)) return ctx.fail(e, () => ctx.go({ name: 'step', profileId, stepId, explain: true }));
          }
          toMap();
        })();
      }, 'big-button', { 'data-testid': 'understood' }),
      button('다음에 다시', toMap, 'choice', { 'data-testid': 'later' }),
    );
  } else {
    bottom.append(button('다른 문제', () => ctl.skip(), 'choice', { 'data-testid': 'skip' }));
  }
  ctl.start();

  return {
    unmount: () => {
      ctx.debug.bindStep(null);
      ctl.dispose();
    },
  };
}
