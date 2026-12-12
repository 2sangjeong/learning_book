// 확인용 화면(L9). localStorage.debug === '1'일 때만 보이고, 켜져 있을 때만 window.__mb를 연다.
import { h } from './dom.js';
import type { Action, BaseState } from '../logic/activities/contract.js';
import type { Event } from '../logic/events.js';
import type { Answer } from '../logic/problem.js';
import { createFpsMeter } from './probe/fpsMeter.js';
import { runBench, type BenchResult } from './view3d/bench.js';
import type { Route } from './router.js';

import { SENTENCE_GAP_MAX, STEP_MS, WORD_GAP_MAX, type GapSettings } from './voiceGaps.js';

export const DEBUG_KEY = 'debug';
/** 패널 접힘 상태('1' = 접힘). 확인용 화면 켜기/끄기(DEBUG_KEY)와 따로 둔다. */
export const DEBUG_COLLAPSED_KEY = 'debug.collapsed.v1';
export const EVENT_LOG_MAX = 20;

export const isDebugOn = (storage: Pick<Storage, 'getItem'>): boolean => storage.getItem(DEBUG_KEY) === '1';

export interface EventLog {
  add(ev: Event): void;
  /** 이벤트가 아닌 한 줄 기록(예: 버린 묶음). */
  note(type: string, detail: string): void;
  list(): Array<{ type: string; stepId: string; ts: string }>;
}

/** 최근 이벤트 몇 개만 기억한다. */
export function createEventLog(max = EVENT_LOG_MAX): EventLog {
  const items: Array<{ type: string; stepId: string; ts: string }> = [];
  return {
    add(ev): void {
      items.push({ type: ev.type, stepId: ev.stepId, ts: ev.ts });
      while (items.length > max) items.shift();
    },
    note(type, detail): void {
      items.push({ type, stepId: detail, ts: new Date().toISOString() });
      while (items.length > max) items.shift();
    },
    list: () => [...items],
  };
}

/** 단계 화면이 확인용 화면에 내주는 손잡이 */
export interface StepHandle {
  state(): BaseState;
  intent(a: Action): void;
  answer(v: Answer): void;
  /** 로직 좌표 → 화면 좌표(client px). E2E가 조각 위치를 읽는 데 쓴다. */
  toClient?(x: number, y: number): [number, number];
  /** 조각이 지금 화면에 그려진 위치(client px). 없으면 null. */
  pieceClient?(id: string): [number, number] | null;
}

export interface VoiceStats { latencyMs: number | null; cacheStatus: string | null; audioSession: string }

export interface DebugDeps {
  storage: Storage;
  loadVersion: () => Promise<string>;
  getRoute: () => Route;
  /** 목소리 확인용: 마지막 클립의 지연(say를 부른 때부터 소리 시작까지, ms)과 cf-cache-status */
  voiceStats?: () => VoiceStats;
  /** 부모 목소리 쉼 조절(T26). 없으면 조절 칸을 그리지 않는다. */
  gaps?: GapSettings;
  /** "들어 보기": 팩이 있을 때만 available. play는 지금 값으로 문장 둘과 하나~다섯 세기를 재생한다. */
  preview?: { available(): boolean; play(): void };
}

export interface Debug {
  enabled(): boolean;
  setEnabled(on: boolean): void;
  logEvent(ev: Event): void;
  /** 보관함이 서버 거절로 버린 묶음을 이벤트 목록에 한 줄 남긴다(내용 없음). */
  logDrop(count: number, status: number): void;
  bindStep(h: StepHandle | null): void;
  setMsToMenu(ms: number): void;
  /** 켜져 있으면 화면 구석에 붙인다. */
  mount(host: HTMLElement): void;
}

export function createDebug(deps: DebugDeps): Debug {
  const log = createEventLog();
  let step: StepHandle | null = null;
  let msToMenu: number | null = null;
  let version = '-';
  let overlay: HTMLElement | null = null;
  let host: HTMLElement | null = null;
  let stopLoop: (() => void) | null = null;
  let fpsText = '-';
  let benchText = '-';
  let benchResult: BenchResult | null = null;
  let stopBench: (() => void) | null = null;
  // 쉼 조절 칸은 한 번만 만든다(1초마다 다시 그리는 칸 안에 두면 끄는 도중 끊긴다).
  let collapsed = false;
  try {
    collapsed = deps.storage.getItem(DEBUG_COLLAPSED_KEY) === '1';
  } catch {
    // 저장소를 읽을 수 없으면 펼친 채 시작한다
  }
  const title = h('span', { class: 'debug-title', text: '확인용' });
  const toggle = h('button', { class: 'debug-button debug-toggle', text: collapsed ? '확인' : '접기', attrs: { type: 'button', 'data-testid': 'debug-collapse' } });
  const bar = h('div', { class: 'debug-bar' }, title, toggle);
  const head = h('div', {});
  const events = h('div', {});
  const controls = h('div', { class: 'debug-controls', attrs: { 'data-testid': 'gap-controls' } });
  let previewButton: HTMLElement | null = null;
  if (deps.gaps !== undefined) {
    const gaps = deps.gaps;
    const slider = (label: string, key: 'sentenceGapMs' | 'wordGapMs', max: number, testid: string): void => {
      const value = h('span', { text: `${gaps.get()[key]}` });
      const input = h('input', { class: 'debug-range', attrs: { type: 'range', min: '0', max: String(max), step: String(STEP_MS), 'data-testid': testid } }) as HTMLInputElement;
      input.value = String(gaps.get()[key]);
      input.addEventListener('input', () => {
        const next = gaps.set({ [key]: Number(input.value) });
        input.value = String(next[key]);
        value.textContent = String(next[key]);
      });
      controls.append(h('label', { class: 'debug-gap' }, h('div', {}, `${label} `, value), input));
    };
    slider('문장 사이 쉼(ms)', 'sentenceGapMs', SENTENCE_GAP_MAX, 'gap-sentence');
    slider('숫자 사이 쉼(ms)', 'wordGapMs', WORD_GAP_MAX, 'gap-word');
    if (deps.preview !== undefined) {
      const preview = deps.preview;
      previewButton = h('button', { class: 'debug-button', text: '들어 보기', attrs: { type: 'button', 'data-testid': 'gap-preview' } });
      previewButton.addEventListener('click', () => preview.play());
      controls.append(previewButton);
    }
  }
  const benchButton = h('button', { class: 'debug-button', text: '50블록 장면', attrs: { type: 'button', 'data-testid': 'bench-start' } });
  benchButton.addEventListener('click', () => {
    if (stopBench !== null || host === null) return;
    stopBench = runBench(
      host,
      (r) => {
        benchResult = r;
        benchText = `${r.blocks}블록 ${r.avg.toFixed(1)}fps`;
        paint();
      },
      () => {
        stopBench = null;
      },
    );
  });

  const hooks = {
    route: (): Route => deps.getRoute(),
    state: (): BaseState | null => step?.state() ?? null,
    pieceCount: (): number => {
      const s = step?.state() as (BaseState & { pieces?: unknown[] }) | undefined;
      return s?.pieces?.length ?? 0;
    },
    dispatch: (a: Action): void => step?.intent(a),
    answer: (v: Answer): void => step?.answer(v),
    events: () => log.list(),
    fps: (): string => fpsText,
    toClient: (x: number, y: number): [number, number] | null => step?.toClient?.(x, y) ?? null,
    pieceClient: (id: string): [number, number] | null => step?.pieceClient?.(id) ?? null,
    bench: (): BenchResult | null => benchResult,
    voice: (): VoiceStats => deps.voiceStats?.() ?? { latencyMs: null, cacheStatus: null, audioSession: '미적용' },
  };
  const win = window as unknown as { __mb?: typeof hooks };

  /** 접힘 상태를 화면에 맞춘다: 남는 것은 버튼 하나뿐이고, 그리는 일(paint)도 멈춘다. */
  function applyCollapsed(): void {
    toggle.textContent = collapsed ? '확인' : '접기';
    if (overlay !== null) overlay.className = collapsed ? 'debug-overlay debug-collapsed' : 'debug-overlay';
    title.hidden = collapsed;
    head.hidden = collapsed;
    events.hidden = collapsed;
    controls.hidden = collapsed;
    if (!collapsed) paint();
  }
  toggle.addEventListener('click', () => {
    collapsed = !collapsed;
    try {
      if (collapsed) deps.storage.setItem(DEBUG_COLLAPSED_KEY, '1');
      else deps.storage.removeItem(DEBUG_COLLAPSED_KEY);
    } catch {
      // 저장소를 쓸 수 없으면 이번 화면에서만 접힌다
    }
    applyCollapsed();
  });

  function paint(): void {
    if (overlay === null || collapsed) return;
    const stats = hooks.voice();
    controls.hidden = hooks.route().name === 'step'; // 활동 화면에서는 끌기를 가리지 않게 접는다(쉼 조절은 지도에서)
    if (previewButton !== null) previewButton.hidden = !(deps.preview?.available() ?? false);
    const lines = [
      `fps ${fpsText}`,
      `조각 ${hooks.pieceCount()}`,
      `50블록 ${benchText}`,
      `음성 지연 ${stats.latencyMs === null ? '-' : `${stats.latencyMs}ms`}`,
      `음성 캐시 ${stats.cacheStatus ?? '-'}`,
      `오디오 세션: ${stats.audioSession}`,
      `버전 ${version}`,
      `첫 화면 ${msToMenu === null ? '-' : `${msToMenu}ms`}`,
    ];
    head.replaceChildren(...lines.map((t) => h('div', { text: t })), benchButton);
    events.replaceChildren(...log.list().map((e) => h('div', { text: `${e.type} ${e.stepId}` })));
  }

  function startLoop(): void {
    let meter = createFpsMeter();
    let windowStart = 0;
    let raf = 0;
    const frame = (now: number): void => {
      meter.tick(now);
      if (windowStart === 0) windowStart = now;
      if (now - windowStart >= 1000) {
        const s = meter.summary();
        fpsText = s.frames > 0 ? s.avg.toFixed(1) : '-';
        meter = createFpsMeter();
        windowStart = 0;
        paint();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    stopLoop = () => cancelAnimationFrame(raf);
  }

  function apply(): void {
    const on = isDebugOn(deps.storage);
    if (on) {
      win.__mb = hooks;
      if (overlay === null && host !== null) {
        overlay = h('div', { class: 'debug-overlay', attrs: { 'data-testid': 'debug' } });
        overlay.append(bar, controls, head, events); // 쉼 조절 칸을 위에 둔다(가로 화면에서도 잘리지 않게)
        host.append(overlay);
        void deps.loadVersion().then((v) => {
          version = v;
          paint();
        }, () => {});
        startLoop();
        applyCollapsed();
      }
      paint();
    } else {
      delete win.__mb;
      stopLoop?.();
      stopLoop = null;
      stopBench?.();
      overlay?.remove();
      overlay = null;
    }
  }

  return {
    enabled: () => isDebugOn(deps.storage),
    setEnabled(on): void {
      try {
        if (on) deps.storage.setItem(DEBUG_KEY, '1');
        else deps.storage.removeItem(DEBUG_KEY);
      } catch {
        // 저장소를 쓸 수 없으면 켜지지 않는다
      }
      apply();
    },
    logEvent: (ev) => log.add(ev),
    logDrop: (count, status) => log.note('outbox_dropped', `${count}개 응답 ${status}`),
    bindStep: (s) => {
      step = s;
    },
    setMsToMenu(ms): void {
      msToMenu = ms;
      paint();
    },
    mount(el): void {
      host = el;
      apply();
    },
  };
}
