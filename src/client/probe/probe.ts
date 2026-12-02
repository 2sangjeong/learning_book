import './probe.css';
import { createFpsMeter, type FpsMeter, type FpsSummary } from './fpsMeter.js';
import { createProbeScene, type ProbeScene, type SceneOptions } from './scene.js';

const MEASURE_MS = 30000;

interface Levers {
  dpr15: boolean;
  noShadow: boolean;
  noAA: boolean;
}

interface RunRecord {
  /** 1부터 세는 측정 순서 */
  seq: number;
  startedAt: string;
  label: string;
  levers: Levers;
  effectiveDpr: number;
  summary: FpsSummary;
  completed: boolean;
}

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} 없음`);
  return el as T;
};

// ---- 터치 제스처 막기 (확대, 더블탭, 길게 누르기 메뉴) ----
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(t, (e) => e.preventDefault());
}
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
document.addEventListener('dragstart', (e) => e.preventDefault());

// ---- 상태 ----
const levers: Levers = { dpr15: false, noShadow: false, noAA: false };
const runs: RunRecord[] = [];
let scene: ProbeScene | null = null;
let meter: FpsMeter | null = null;
let measuring = false;
let measureStart = 0;
let runSeq = 0;
let runStartedAt = '';
let voicesReadyMs: number | null = null;
let audioCtx: AudioContext | null = null;
let lastPaint = 0;
let started = false;
let totalDrags = 0;
let soundHeard: 'yes' | 'no' | null = null;
let spoke = false;
let audioState: string | null = null;
let swRegister = '시험 안 함';
let sceneError: string | null = null;
let initialFirstFrameMs: number | null = null;

const sceneOpts = (): SceneOptions => ({
  maxDpr: levers.dpr15 ? 1.5 : 2,
  shadows: !levers.noShadow,
  antialias: !levers.noAA,
});
const leverLabel = (): string =>
  [levers.dpr15 ? 'DPR 1.5' : null, levers.noShadow ? '그림자 끔' : null, levers.noAA ? 'AA 끔' : null].filter(Boolean).join(' + ') || '기본';

function setStatus(text: string): void {
  $('status').textContent = text;
}

function paintFps(s: FpsSummary, remainingMs: number | null): void {
  $('fps').textContent = s.frames > 0 ? s.avg.toFixed(1) : '-';
  const rest = remainingMs === null ? '' : ` / 남은 ${Math.ceil(remainingMs / 1000)}초`;
  $('fps-detail').textContent = s.frames > 0 ? `최저 ${s.min.toFixed(1)} / 하위5% ${s.p5.toFixed(1)} / 프레임 ${s.frames}${rest}` : '';
}

function finishRun(completed: boolean): void {
  if (!measuring || !meter) return;
  measuring = false;
  const summary = meter.summary();
  runs.push({ seq: runSeq, startedAt: runStartedAt, label: leverLabel(), levers: { ...levers }, effectiveDpr: scene?.effectiveDpr ?? 0, summary, completed });
  paintFps(summary, null);
  setStatus(completed ? `측정 끝 (${leverLabel()}): 평균 ${summary.avg.toFixed(1)} fps` : '측정 중단');
}

function onFrame(now: number): void {
  if (!measuring || !meter) return;
  if (measureStart === 0) measureStart = now;
  meter.tick(now);
  const elapsed = now - measureStart;
  if (elapsed >= MEASURE_MS) {
    finishRun(true);
    return;
  }
  if (now - lastPaint > 500) {
    lastPaint = now;
    paintFps(meter.summary(), MEASURE_MS - elapsed);
  }
}

function buildScene(): void {
  scene?.dispose();
  scene = null;
  try {
    const s = createProbeScene($('stage'), sceneOpts(), {
      onFrame,
      onDragSuccess: () => {
        totalDrags++;
      },
    });
    scene = s;
    sceneError = null;
    if (initialFirstFrameMs === null) {
      requestAnimationFrame(function wait() {
        const ms = s.firstFrameMs();
        if (ms === null) requestAnimationFrame(wait);
        else initialFirstFrameMs = Math.round(ms);
      });
    }
  } catch (e) {
    sceneError = e instanceof Error ? e.message : String(e);
    setStatus(`3D를 시작하지 못했습니다: ${sceneError}`);
  }
}

function beginMeasure(): void {
  if (!scene) return;
  finishRun(false);
  meter = createFpsMeter();
  measureStart = 0;
  lastPaint = 0;
  measuring = true;
  runSeq++;
  runStartedAt = new Date().toISOString();
  setStatus(`측정 중 (${leverLabel()}): 30초 동안 블록 하나를 틀에 넣었다 뺐다 하세요`);
}

// ---- 소리 ----
function koVoices(): SpeechSynthesisVoice[] {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('ko'));
}

/** 클릭 핸들러 안에서 동기로 호출한다: iOS는 사용자 제스처 안의 speak만 소리를 낸다. */
function speakNow(): void {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance('하나, 둘, 셋');
  u.lang = 'ko-KR';
  const ko = koVoices()[0];
  if (ko) u.voice = ko; // 아직 목록이 없으면 비워 두고 OS 기본 한국어 음성에 맡긴다
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  spoke = true;
}

/** 소리 시작(speak)은 기다리지 않는다. 기다리는 것은 보고서에 넣을 음성 목록뿐이다. */
async function unlockAudio(): Promise<void> {
  speakNow();
  try {
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC) {
      const ctx = (audioCtx ??= new AC());
      await ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.connect(ctx.destination);
      src.start(0);
      audioState = ctx.state;
    } else {
      audioState = 'AudioContext 없음';
    }
  } catch (e) {
    audioState = `오류: ${e instanceof Error ? e.name : String(e)}`;
  }
  const t0 = performance.now();
  if (koVoices().length === 0 && 'speechSynthesis' in window) {
    // 목록이 아직 안 불러와졌을 수 있다: voiceschanged를 최대 1.5초 기다린다
    await new Promise<void>((resolve) => {
      const done = (): void => {
        speechSynthesis.removeEventListener('voiceschanged', onChange);
        clearTimeout(waitId);
        resolve();
      };
      const onChange = (): void => { if (koVoices().length > 0) done(); };
      const waitId = setTimeout(done, 1500);
      speechSynthesis.addEventListener('voiceschanged', onChange);
    });
  }
  voicesReadyMs = koVoices().length > 0 ? Math.round(performance.now() - t0) : null;
}

// ---- 보고서 ----
function hexId(): string {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

function insecureApis(): Record<string, boolean> {
  let ls = false;
  try {
    localStorage.setItem('probe-test', '1');
    localStorage.removeItem('probe-test');
    ls = true;
  } catch {
    ls = false;
  }
  return {
    randomUUID: typeof crypto.randomUUID === 'function',
    getRandomValues: typeof crypto.getRandomValues === 'function',
    subtle: typeof crypto.subtle === 'object' && crypto.subtle !== null,
    localStorageWrite: ls,
  };
}

function buildReport(): Record<string, unknown> {
  const nav = navigator as Navigator & { standalone?: boolean };
  const voices = koVoices();
  return {
    id: hexId(),
    clientTime: new Date().toISOString(),
    model: $<HTMLInputElement>('model').value.trim(),
    ua: navigator.userAgent,
    screen: { w: screen.width, h: screen.height, innerW: window.innerWidth, innerH: window.innerHeight },
    dpr: window.devicePixelRatio,
    webglRenderer: scene?.rendererName ?? null,
    sceneError,
    isSecureContext: window.isSecureContext,
    serviceWorker: { inNavigator: 'serviceWorker' in navigator, register: swRegister },
    speech: {
      supported: 'speechSynthesis' in window,
      koVoices: voices.map((v) => ({ name: v.name, lang: v.lang, localService: v.localService })),
      spoke,
      voicesReadyMs,
      audioState,
    },
    soundHeard,
    dragSuccess: totalDrags,
    firstFrameMs: initialFirstFrameMs,
    standalone: window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
    insecureContextApis: insecureApis(),
    levers: { ...levers },
    runs,
  };
}

async function send(): Promise<void> {
  finishRun(false);
  const report = buildReport();
  const json = JSON.stringify(report);
  const pre = $('report-json');
  pre.hidden = true;
  $('send-status').textContent = '보내는 중';
  try {
    const res = await fetch('/api/probe-report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: json });
    if (res.status !== 204) throw new Error(`응답 ${res.status}`);
    $('send-status').textContent = '보냈습니다';
  } catch (e) {
    $('send-status').textContent = `보내지 못했습니다(${e instanceof Error ? e.message : String(e)}). 아래 글자를 사진으로 찍어 전해 주세요.`;
    pre.textContent = JSON.stringify(report, null, 1);
    pre.hidden = false;
  }
}

// ---- 화면 연결 ----
function setPressed(id: string, on: boolean): void {
  $(id).setAttribute('aria-pressed', String(on));
}

// 레버는 켜기만 한다. 처음부터 다시 하려면 페이지를 새로고침한다.
function onLever(key: keyof Levers, id: string): void {
  if (levers[key]) return;
  levers[key] = true;
  setPressed(id, true);
  $<HTMLButtonElement>(id).disabled = true;
  buildScene();
  beginMeasure();
}

$('start').addEventListener('click', () => {
  void unlockAudio();
  if (!started) {
    started = true;
    for (const id of ['lever-dpr', 'lever-shadow', 'lever-aa']) $<HTMLButtonElement>(id).disabled = false;
    $('start').textContent = '다시 측정';
  }
  beginMeasure();
});
$('lever-dpr').addEventListener('click', () => onLever('dpr15', 'lever-dpr'));
$('lever-shadow').addEventListener('click', () => onLever('noShadow', 'lever-shadow'));
$('lever-aa').addEventListener('click', () => onLever('noAA', 'lever-aa'));
$('sound-yes').addEventListener('click', () => {
  soundHeard = 'yes';
  setPressed('sound-yes', true);
  setPressed('sound-no', false);
});
$('sound-no').addEventListener('click', () => {
  soundHeard = 'no';
  setPressed('sound-yes', false);
  setPressed('sound-no', true);
});
$('send').addEventListener('click', () => void send());

if ('speechSynthesis' in window) speechSynthesis.getVoices(); // 일부 브라우저는 첫 호출 때 목록을 불러온다

if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/probe-sw.js')
    .then(() => { swRegister = '등록됨'; })
    .catch((e: unknown) => { swRegister = `실패: ${e instanceof Error ? e.name : String(e)}`; });
} else {
  swRegister = 'serviceWorker 없음';
}

buildScene();
if (scene) setStatus('"측정 시작"을 눌러 주세요');
