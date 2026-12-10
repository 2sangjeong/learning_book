// 단계 화면의 흐름(L9). 활동 reducer를 돌리고, 효과를 view·말풍선·음성에 흘려보내고, 이벤트를 outbox에 남긴다.
import type { StepDef } from '../content/types.js';
import type { Action, ActivityDef, BaseState, Effect, PieceView } from '../logic/activities/contract.js';
import type { Generator } from '../logic/generators/index.js';
import type { Device, Event, EventType } from '../logic/events.js';
import { renderLine, type RenderedLine } from '../logic/lines.js';
import { speechKey } from '../logic/voice.js';
import { problemKey, type Answer, type Problem } from '../logic/problem.js';
import { AuthExpiredError, type Api } from './api.js';
import { choiceSpecFor, type ChoiceSpec } from './choiceSpec.js';
import { newId } from './ids.js';
import type { Outbox } from './outbox.js';
import type { Speaker } from './speech.js';
import type { ActivityView } from './view3d/contract.js';

/** 화면이 구현하는 알림. 모두 선택이다. */
export interface ControllerUi {
  setLine?(line: RenderedLine): void;
  setChoices?(spec: ChoiceSpec | null): void;
  /** 서버 진도가 awaitingConfirm이 됨 → 설명 화면 */
  requestExplain?(): void;
  /** 단계를 끝냄(drag 방식) → 지도 */
  onStepDone?(): void;
  /** 로그인 만료 → "엄마아빠를 불러주세요" 화면 */
  onAuthExpired?(): void;
  onState?(state: BaseState): void;
  /** 활동이 문제를 시작하지 못함(내용 오류 등): 멈춘 화면 대신 안내를 보인다. 없으면 오류를 그대로 던진다. */
  onFatal?(error: unknown): void;
}

export interface StepControllerDeps {
  step: StepDef;
  activity: ActivityDef;
  generator: Generator;
  view: ActivityView;
  speaker: Speaker;
  outbox: Pick<Outbox, 'push' | 'flush'>;
  api: Pick<Api, 'progress'>;
  profileId: string;
  device: Device;
  now: () => number;
  /** L9 계약에 없던 추가 항목: 조작 방식, 설명 모드, 화면 알림 */
  interaction?: 'drag' | 'tap';
  explain?: boolean;
  /** 복습(review)·미리 하기(peek)는 진도에 세지 않는다: 이벤트에 mode를 싣고, 단계 끝·설명 화면으로 보내지 않는다. 기본 normal. */
  mode?: 'normal' | 'review' | 'peek';
  ui?: ControllerUi;
  /** 맞힌 뒤 식을 보여 두는 최소 시간(ms). 기본 2500. 읽어 주는 음성이 더 길면 끝날 때까지 기다린다. */
  equationHoldMs?: number;
  /** keepGoing 문장이 끝난 뒤 아이가 가만히 있으면 autoPlace를 보내기까지의 시간(ms). 기본 IDLE_AUTOPLACE_MS. */
  idleAutoPlaceMs?: number;
}

export interface StepController {
  start(): void;
  skip(): void;
  dispose(): void;
  intent(a: Action): void;
  answer(value: Answer): void;
  state(): BaseState;
}

const MAX_REDRAW = 20;
export const EQUATION_HOLD_MS = 2500;
/** 묶은 뒤 남은 낱개 안내(keepGoing)가 끝나고 아이 조작이 이만큼 없으면 남은 낱개를 대신 옮긴다(보이지 않는 대기). 아빠가 조정할 수 있는 값 하나. */
export const IDLE_AUTOPLACE_MS = 8000;
const KEEP_GOING_LINE = 'keepGoing';
const hold = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 칸에 놓인 막대·낱개 수(만들기의 답) */
function builtOf(pieces: PieceView[]): { rods: number; ones: number } {
  const onSlot = pieces.filter((p) => p.slot !== null);
  const rods = onSlot.filter((p) => p.kind === 'rod').length;
  return { rods, ones: onSlot.length - rods };
}

/** "다 했어요" 버튼이 보이는 때: 활동이 submit으로 판정하고(activity.submits) 조작 중이며 설명 모드가 아닐 때(설명 모드의 submit은 판정하지 않는다). */
export function submitVisible(activity: ActivityDef, s: BaseState): boolean {
  return activity.submits === true && s.phase === 'manipulate' && !s.explain;
}

export function createStepController(deps: StepControllerDeps): StepController {
  const { step, activity, generator, view, speaker, outbox, api, profileId, device, now } = deps;
  const interaction = deps.interaction ?? 'drag';
  const explain = deps.explain ?? false;
  const mode = deps.mode ?? 'normal';
  const ui = deps.ui ?? {};
  const equationHoldMs = deps.equationHoldMs ?? EQUATION_HOLD_MS;
  const idleAutoPlaceMs = deps.idleAutoPlaceMs ?? IDLE_AUTOPLACE_MS;

  let state: BaseState;
  let key = '';
  let startedAt = 0;
  let gen = 0; // 문제가 바뀌거나 정리되면 올린다. 이전 문제의 비동기 작업은 이 값이 달라지면 멈춘다.
  let drainGen = -1;
  let started = false;
  let disposed = false;
  let intentBound = false;
  let upcoming: Problem | null = null; // 한 문제 앞서 뽑아 둔 다음 문제(미리 받기용)
  let idleOn = false; // keepGoing 문장이 끝난 뒤 manipulate인 동안 true. 조작이 있을 때마다 시간을 다시 센다.
  let idleWait: ReturnType<typeof setTimeout> | null = null;
  let choicesShown: string | null | undefined; // 지금 그려 둔 숫자 카드의 내용(카드 없음 null, 아직 안 그림 undefined). 같은 카드는 다시 그리지 않는다.

  const emit = (type: EventType, payload: Record<string, unknown> = {}): void => {
    if (explain) return; // 설명 모드는 진도에 세지 않는다
    const ev: Event = { eventId: newId(), ts: new Date(now()).toISOString(), device, stepId: step.id, type, ...(mode === 'normal' ? {} : { mode }), ...payload };
    outbox.push(ev, profileId);
  };

  const render = (): void => {
    view.render(activity.pieces(state), activity.slots(state), activity.scene?.(state) ?? null, activity.plates?.(state));
    // 효과 재생이 끝나며 render가 다시 불려도 같은 카드를 새로 만들면 아이가 고르던 막대·낱개 선택이 지워진다.
    const spec = state.phase === 'ask' ? choiceSpecFor(state.problem, state.askStage) : null;
    const shown = spec === null ? null : JSON.stringify(spec);
    if (shown !== choicesShown) {
      choicesShown = shown;
      ui.setChoices?.(spec);
    }
    ui.onState?.(state);
  };

  const clearIdle = (): void => {
    idleOn = false;
    if (idleWait !== null) clearTimeout(idleWait);
    idleWait = null;
  };

  const armIdle = (): void => {
    if (idleWait !== null) clearTimeout(idleWait);
    const g = gen;
    idleWait = setTimeout(() => {
      idleWait = null;
      if (g !== gen || disposed || state.phase !== 'manipulate') return clearIdle();
      intent({ t: 'autoPlace' }); // 질문으로 넘어가면 intent가 대기를 정리한다
    }, idleAutoPlaceMs);
  };

  /** 말풍선을 바꾸고 읽기를 줄 세운다(앞 말을 끊지 않는다). 읽기가 끝나면 resolve한다. */
  const say = (lineKey: string, vars: Record<string, number>): Promise<void> => {
    const frags = step.lines[lineKey];
    if (frags === undefined) return Promise.resolve();
    const rendered = renderLine(frags, vars);
    ui.setLine?.(rendered);
    return speaker.say(rendered);
  };

  /** 다음 효과도 말이면 이 말이 끝날 때까지 기다려 순서대로 읽는다. 아니면 기다리지 않는다(그림 재생과 함께 흐른다). */
  async function playEffect(e: Effect, next?: Effect): Promise<void> {
    if (e.t === 'say') {
      const spoken = say(e.line, e.vars);
      if (e.line === KEEP_GOING_LINE) {
        const g = gen;
        const arm = (): void => {
          if (g !== gen || disposed || state.phase !== 'manipulate') return; // 그 사이 문제가 바뀌었거나 아이가 직접 끝냈다
          idleOn = true;
          armIdle();
        };
        void spoken.then(arm, arm); // 읽기가 실패해도 대기는 시작한다(멈춤 방지가 speaker의 항상 resolve 계약에 걸리지 않게)
      }
      if (next?.t === 'say') await spoken;
      return;
    }
    if (e.t === 'showEquation') {
      // 맞히면 식을 천천히 보여 준다: 읽기가 끝나고 최소 시간이 지날 때까지 다음 문제로 넘어가지 않는다.
      const spoken = say(e.line, e.vars);
      const shown = view.play(e).catch(() => undefined);
      await Promise.all([spoken, shown, hold(equationHoldMs)]);
      return;
    }
    try {
      await view.play(e, e.t === 'countTogether' ? speaker.count(e.spoken, e.groupStarts) : undefined);
    } catch {
      // 그림 재생이 실패해도 흐름은 멈추지 않는다
    }
  }

  async function checkProgress(): Promise<void> {
    try {
      await outbox.flush();
      const prog = await api.progress(profileId);
      if (disposed || mode !== 'normal') return; // 복습·미리 하기는 문제가 계속 이어진다
      const st = prog[step.id]?.state;
      if (st === 'awaitingConfirm') ui.requestExplain?.();
      else if (st === 'complete' && interaction === 'drag') ui.onStepDone?.();
    } catch (e) {
      // 연결이 끊긴 것은 괜찮다(기록은 outbox에 남아 있다). 로그인 만료만 알린다.
      if (e instanceof AuthExpiredError && !disposed) ui.onAuthExpired?.();
    }
  }

  /** 이 문제에서 나올 수 있는 문장의 키(목소리 클립 찾기용). 없는 줄은 say처럼 건너뛴다. */
  function speechKeysOf(problem: Problem): string[] {
    const keys: string[] = [];
    for (const { line, vars } of activity.lineVars(problem, { explain })) {
      const frags = step.lines[line];
      if (frags === undefined) continue;
      const key = speechKey(renderLine(frags, vars).speech);
      if (key !== '') keys.push(key);
    }
    return keys;
  }

  /** 미리 받기는 보조다: 실패해도 지금 문제의 흐름에는 영향이 없다. */
  function prefetchFor(problem: Problem | null | undefined): void {
    if (problem === null || problem === undefined) return;
    try {
      speaker.prefetch(speechKeysOf(problem));
    } catch {
      // 무시
    }
  }

  /** 다음 문제를 한 문제 앞서 뽑아 두고 그 문장을 미리 받는다. 못 뽑으면 다음에 고를 때 다시 뽑는다. */
  function drawAhead(): void {
    try {
      const p = generator.next();
      upcoming = p ?? null;
    } catch {
      upcoming = null;
    }
    prefetchFor(upcoming);
  }

  function takeNext(): Problem {
    const p = upcoming ?? generator.next();
    upcoming = null;
    return p;
  }

  function begin(problem: Problem): void {
    gen += 1;
    clearIdle();
    speaker.cancel();
    key = problemKey(problem);
    startedAt = now();
    state = activity.init(problem, { interaction, explain });
    emit('problem_start', { problemKey: key });
    prefetchFor(problem); // 단계 첫 문제와, 앞서 뽑았다가 쓰게 된 문제(이미 받았으면 그대로)
    if (upcoming === null) drawAhead();
    view.reset(key);
    choicesShown = undefined; // 새 문제는 카드를 (같은 내용이어도) 새로 그린다
    render();
    kick();
  }

  /** 다음 문제를 고르고 시작한다. 고르거나 시작하지 못하면 화면에 알린다(멈춘 화면으로 두지 않는다). */
  function beginNext(pick: () => Problem): void {
    try {
      begin(pick());
    } catch (e) {
      gen += 1;
      clearIdle();
      speaker.cancel();
      if (ui.onFatal === undefined) throw e;
      ui.onFatal(e);
    }
  }

  function kick(): void {
    if (drainGen === gen) return;
    drainGen = gen;
    void drain(gen);
  }

  async function drain(g: number): Promise<void> {
    try {
      await drainLoop(g);
    } finally {
      if (drainGen === g) drainGen = -1; // 끝났으면 다음 입력이 다시 시작할 수 있다
    }
  }

  async function drainLoop(g: number): Promise<void> {
    let played = 0;
    for (;;) {
      if (g !== gen) return;
      if (played < state.effects.length) {
        await playEffect(state.effects[played] as Effect, state.effects[played + 1]);
        played += 1;
        continue;
      }
      if (state.effects.length > 0 || state.phase === 'feedback') {
        state = activity.reduce(state, { t: 'effectsConsumed' });
        played = 0;
        render();
        continue;
      }
      if (state.phase === 'helping') {
        state = activity.reduce(state, { t: 'helpDone' });
        played = 0;
        render();
        continue;
      }
      if (state.phase === 'done') {
        void checkProgress();
        beginNext(takeNext);
      }
      return;
    }
  }

  function emitAnswer(value: Answer, before: BaseState, next: BaseState): void {
    // 그림→식 활동의 식 고르기(stage 'equation')는 맞아도 문제를 푼 것이 아니다. correct는 그 단계에서 맞혔는지만 뜻하고, 진도는 서버가 stage 'equation'이 아닌 answer만 센다.
    const stage = before.askStage;
    emit('answer', {
      value,
      ...(stage === undefined ? {} : { stage }),
      correct: stage === 'equation' ? next.askStage === 'sum' : before.result === null && next.result !== null,
      helpShown: before.helpUsed,
      problemKey: key,
      msSinceProblemStart: Math.max(0, now() - startedAt),
    });
    if (next.phase === 'helping') emit('help_count_together', { problemKey: key });
  }

  function intent(a: Action): void {
    const before = state;
    const next = activity.reduce(before, a);
    if (next === before) return;
    if (a.t === 'drop') {
      const snapped = next.effects.slice(before.effects.length).some((e) => e.t === 'snap' && e.pieceId === a.pieceId);
      emit('drag_drop', { pieceId: a.pieceId, x: a.at.x, y: a.at.y, snapped });
    } else if (a.t === 'tap') {
      // 누르기로 낱개를 줄에 보낸 것도 놓은 것으로 남긴다(좌표 없음)
      const onSlot = next.effects.slice(before.effects.length).some((e) => e.t === 'snap' && e.pieceId === a.pieceId);
      emit('drag_drop', { pieceId: a.pieceId, onSlot, via: 'tap' });
    } else if (a.t === 'answer') {
      emitAnswer(a.value, before, next);
    } else if (a.t === 'submit' && before.result === null && (next.result !== null || next.phase === 'helping')) {
      // "다 했어요": 활동이 답을 정하고(몇씩 몇 묶음), 없으면 매트에 놓은 막대·낱개 수가 답이다(만들기). 합만 맞아 낱개를 묶어 준 submit은 판정이 아니므로 남기지 않는다.
      emitAnswer(activity.submittedAnswer?.(next) ?? { built: builtOf(activity.pieces(next)) }, before, next);
    }
    state = next;
    if (idleOn) {
      if (next.phase !== 'manipulate') clearIdle();
      else if (a.t === 'drop') armIdle(); // 놓기도 조작이다: 8초를 다시 센다
    }
    render();
    kick();
  }

  return {
    start(): void {
      if (disposed) return;
      if (!intentBound) {
        intentBound = true;
        view.onIntent(intent);
        view.onTouch?.(() => {
          if (idleOn) armIdle(); // 누르기(끌기 시작 포함)도 조작이다
        });
      }
      if (!started) {
        started = true;
        emit('step_start');
      }
      beginNext(takeNext);
    },
    skip(): void {
      if (disposed || !started) return;
      emit('problem_skip', { problemKey: key });
      beginNext(() => {
        let p = takeNext();
        for (let i = 0; i < MAX_REDRAW && problemKey(p) === key; i++) p = generator.next();
        return p;
      });
    },
    dispose(): void {
      disposed = true;
      gen += 1;
      clearIdle();
      speaker.cancel();
      view.unmount();
    },
    intent,
    answer: (value) => intent({ t: 'answer', value }),
    state: () => state,
  };
}
