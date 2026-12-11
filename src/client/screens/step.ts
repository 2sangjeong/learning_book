import { activities } from '../../logic/activities/index.js';
import { createGenerator } from '../../logic/generators/index.js';
import { createRng } from '../../logic/rng.js';
import type { Answer } from '../../logic/problem.js';
import { AuthExpiredError } from '../api.js';
import { confirmUnderstood } from '../confirmFlow.js';
import { canEnterStep, effectiveMode, PEEK_NEEDS_PIN } from '../mapModel.js';
import { clearPeek, hasPeek } from '../peekGrant.js';
import { formatRoute, type StepMode } from '../router.js';
import { button, clear, h } from '../dom.js';
import { equationLabel, type ChoiceSpec } from '../choiceSpec.js';
import { createStepController, submitVisible } from '../stepController.js';
import type { Stage } from '../view3d/contract.js';
import { mountStage } from '../view3d/mountStage.js';
import { createStage } from '../view3d/stage.js';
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
  } else if (spec.kind === 'equations') {
    // 화면 기호는 equationLabel(빼기 U+2212, 곱하기 U+00D7). 답의 op는 카드에 있을 때(빼기·곱하기 식)만 싣는다.
    for (const e of spec.choices) {
      const value: Answer = e.op === undefined ? { a: e.a, b: e.b } : { a: e.a, b: e.b, op: e.op };
      host.append(card(equationLabel(e), () => answer(value), 'equation-card'));
    }
  } else if (spec.kind === 'places') {
    // 막대·낱개: 글자가 카드 앞
    renderRows(host, card, [{ label: '막대', values: spec.tens }, { label: '낱개', values: spec.ones }], 'before', ([tens, ones]) => answer({ tens, ones }));
  } else {
    // 곱하기 그림을 식으로: "[2][3][4][5] 개씩" / "[2][3][4][5] 묶음", 글자가 카드 뒤(M8.1 §1.3)
    renderRows(host, card, [{ label: '개씩', values: spec.each }, { label: '묶음', values: spec.groups }], 'after', ([a, b]) => answer({ a, b, op: 'x' }));
  }
}

/** 두 줄 카드: 한 줄에 한 장씩 고르고(고른 카드 표시) 두 줄을 다 고르면 done(윗줄 값, 아랫줄 값)을 부른다. */
function renderRows(
  host: HTMLElement,
  card: (label: string, onClick: () => void) => HTMLButtonElement,
  rows: [{ label: string; values: number[] }, { label: string; values: number[] }],
  labelAt: 'before' | 'after',
  done: (picked: [number, number]) => void,
): void {
  const picked: [number | null, number | null] = [null, null];
  rows.forEach((r, i) => {
    const label = h('span', { class: `card-label card-label-${labelAt}`, text: r.label });
    const row = h('div', { class: `card-row card-row-${labelAt}` });
    const cards = r.values.map((n) =>
      card(String(n), () => {
        picked[i] = n;
        cards.forEach((c) => c.classList.toggle('selected', c.textContent === String(n)));
        const [top, bottom] = picked;
        if (top !== null && bottom !== null) done([top, bottom]);
      }),
    );
    if (labelAt === 'before') row.append(label, ...cards);
    else row.append(...cards, label);
    host.append(row);
  });
}

/**
 * 주소로 들어온 단계가 서버 진도에서 잠겨 있으면 지도로 돌려보낸다. 연결이 끊겨 확인하지 못하면 normal은 그대로 열고, review·peek는 지도로 보낸다.
 * 서버 진도에 맞지 않는 review·peek(열린 단계의 peek, 끝나지 않은 단계의 review)는 normal로 열고 주소도 맞게 고쳐 둔다(풀이가 사라지지 않게).
 */
export function stepScreen(ctx: Ctx, profileId: string, stepId: string, explain: boolean, mode: StepMode = 'normal'): Screen {
  let inner: Screen = {};
  let alive = true;
  clear(ctx.root);
  // 미리 하기: PEEK_NEEDS_PIN이 켜져 있어(2026-12-11부터) 지도에서 부모 PIN을 거친 메모리 허가가 있을 때만 열린다(새로고침·주소 직접 입력은 지도로 간다).
  const peeking = mode === 'peek';
  const grant = (): boolean => hasPeek(profileId, stepId);
  if (peeking && !canEnterStep('locked', mode, grant(), PEEK_NEEDS_PIN)) {
    ctx.go({ name: 'map', profileId });
    return {};
  }
  void (async () => {
    let eff: StepMode | null = mode;
    try {
      const progress = await ctx.api.progress(profileId);
      if (!alive) return;
      const st = progress[stepId]?.state;
      eff = effectiveMode(st, mode);
      if (eff === null || (st !== undefined && !canEnterStep(st, eff, grant(), PEEK_NEEDS_PIN))) {
        ctx.go({ name: 'map', profileId });
        return;
      }
    } catch (e) {
      if (e instanceof AuthExpiredError) return ctx.gate.trip();
      eff = effectiveMode(undefined, mode);
      if (eff === null) {
        ctx.go({ name: 'map', profileId });
        return;
      }
    }
    if (!alive) return;
    if (eff !== mode) history.replaceState(null, '', formatRoute({ name: 'step', profileId, stepId, explain, mode: eff }));
    inner = buildStep(ctx, profileId, stepId, explain, eff);
  })();
  return {
    unmount: () => {
      alive = false;
      if (peeking) clearPeek();
      inner.unmount?.();
    },
  };
}

function buildStep(ctx: Ctx, profileId: string, stepId: string, explain: boolean, mode: StepMode): Screen {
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
  // activity.submits인 활동(만들기·몇씩 몇 묶음)은 숫자 카드로 묻지 않고 "다 했어요"로 판정한다. 조작 중일 때만 보인다.
  const submitButton = button('다 했어요', () => ctl.intent({ t: 'submit' }), 'big-button', { 'data-testid': 'submit' });
  submitButton.style.display = 'none';
  bottom.append(submitButton);
  ctx.root.append(
    h('main', { class: 'screen step-screen', attrs: { 'data-screen': 'step', 'data-explain': String(explain), 'data-mode': mode } },
      h('header', { class: 'top-bar' }, button('← 지도', toMap, 'back-button'), h('div', { class: 'step-title', text: step.title })),
      bubble,
      stageEl,
      cards,
      bottom,
    ),
  );

  const view = ctx.makeView(step.activity, profile.settings.interaction);
  // WebGL을 못 쓰는 기기에서도 화면 전체가 멈추지 않게 한다: 무대만 안내 문구로 바꾼다.
  const canvas = h('canvas', { class: 'stage-canvas', attrs: { 'data-testid': 'stage-canvas', role: 'img', 'aria-label': '블록 놀이판' } });
  stageEl.append(canvas);
  const stage: Stage | null = mountStage(canvas, view, (c) => createStage(c, { continuous: () => ctx.debug.enabled() }));
  if (stage === null) {
    clear(stageEl);
    stageEl.append(h('div', { class: 'stage-error', text: '이 기기에서는 블록을 그릴 수 없어요' }));
  }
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
    mode,
    ui: {
      setLine: (l) => {
        bubble.textContent = l.display;
      },
      setChoices: (spec) => renderChoices(cards, spec, (v) => ctl.answer(v)),
      onState: (s) => {
        submitButton.style.display = submitVisible(activity, s) ? '' : 'none';
      },
      requestExplain: () => ctx.go({ name: 'step', profileId, stepId, explain: true, mode: 'normal' }),
      onStepDone: toMap,
      onAuthExpired: () => ctx.gate.trip(),
      onFatal: () => {
        // 활동이 문제를 시작하지 못했다: 멈춘 무대 대신 안내를 보인다.
        bubble.textContent = '앗, 문제를 준비하지 못했어요. 지도로 돌아가 볼까요?';
        clear(cards);
        clear(stageEl);
        stageEl.append(h('div', { class: 'stage-error', attrs: { 'data-testid': 'step-error' }, text: '이 문제를 열 수 없어요' }));
        submitButton.style.display = 'none';
      },
    },
  });
  ctx.debug.bindStep({ state: ctl.state, intent: ctl.intent, answer: ctl.answer, toClient: (x, y) => stage?.toClient(x, y) ?? [0, 0],
    pieceClient: (id) => {
      const p = view.piecePos?.(id);
      return p === null || p === undefined || stage === null ? null : stage.toClient(p.x, p.y);
    },
  });

  if (explain) {
    bubble.textContent = '블록을 움직이면서 설명해 볼까?';
    const confirmError = h('div', { class: 'form-error', attrs: { role: 'status', 'data-testid': 'confirm-error' } });
    bottom.append(
      confirmError,
      button('이해했어요', () => {
        confirmError.textContent = '';
        void confirmUnderstood({
          confirm: () => ctx.withParent((token) => ctx.api.confirm(token, profileId, stepId)),
          onDone: toMap,
          onError: (m) => {
            confirmError.textContent = m;
          },
          onAuthExpired: () => ctx.gate.trip(),
        });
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
      stage?.dispose();
    },
  };
}
