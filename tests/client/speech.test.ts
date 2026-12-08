import { expect, test, vi } from 'vitest';
import type { ClipPlayer } from '../../src/client/clipPlayer.js';
import { createDeviceSpeaker, createSpeaker, type DeviceSpeaker } from '../../src/client/speech.js';
import type { RenderedLine } from '../../src/logic/lines.js';

const line = (speech: string): RenderedLine => ({ display: speech, speech, voices: [null] });
const voice = (lang: string, localService: boolean, name = lang + localService): SpeechSynthesisVoice =>
  ({ lang, localService, name, default: false, voiceURI: name }) as SpeechSynthesisVoice;

interface FakeUtter { text: string; lang: string; voice: SpeechSynthesisVoice | null; volume: number; onend: (() => void) | null; onerror: (() => void) | null }
function setup(voices: SpeechSynthesisVoice[], finish: 'end' | 'never' = 'end') {
  const spoken: FakeUtter[] = [];
  const synth = {
    getVoices: () => voices,
    speak: vi.fn((u: FakeUtter) => { spoken.push(u); if (finish === 'end') queueMicrotask(() => u.onend?.()); }),
    cancel: vi.fn(),
  } as unknown as SpeechSynthesis;
  const utterance = (text: string): SpeechSynthesisUtterance => ({ text, lang: '', voice: null, volume: 1, onend: null, onerror: null }) as unknown as SpeechSynthesisUtterance;
  return { synth, spoken, utterance };
}

test('speaker: enabled=false면 synth.speak 호출 0', async () => {
  const s = setup([voice('ko-KR', true)]);
  const sp = createDeviceSpeaker({ enabled: false, synth: s.synth, utterance: s.utterance });
  await sp.say(line('안녕'));
  sp.unlock();
  expect((s.synth.speak as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
});

test('speaker: ko 음성이 없으면 available=false, say는 바로 끝나고 throw 없음', async () => {
  const s = setup([voice('en-US', true)]);
  const sp = createDeviceSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  expect(sp.available).toBe(false);
  await expect(sp.say(line('안녕'))).resolves.toBeUndefined();
  expect(s.spoken).toHaveLength(0);
  const none = createDeviceSpeaker({ enabled: true, synth: null });
  expect(none.available).toBe(false);
  await expect(none.say(line('안녕'))).resolves.toBeUndefined();
});

test('speaker: localService 음성을 우선', async () => {
  const remote = voice('ko-KR', false, 'remote');
  const local = voice('ko_KR', true, 'local');
  const s = setup([voice('en-US', true), remote, local]);
  const sp = createDeviceSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  expect(sp.available).toBe(true);
  await sp.say(line('열 하나'));
  expect(s.spoken).toHaveLength(1);
  expect(s.spoken[0]!.voice).toBe(local);
  expect(s.spoken[0]!.lang).toBe('ko-KR');
  expect(s.spoken[0]!.text).toBe('열 하나');
});

test('speaker: speak는 say를 부른 같은 동기 구간에서 불린다(사용자 제스처 안)', () => {
  const s = setup([voice('ko-KR', true)]);
  const sp = createDeviceSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  void sp.say(line('안녕'));
  expect(s.spoken).toHaveLength(1); // await 없이 바로 확인
});

test('speaker: 끝나지 않는 음성도 제한 시간 뒤 끝나고, cancel은 대기 중인 say를 끝낸다', async () => {
  const s = setup([voice('ko-KR', true)], 'never');
  const sp = createDeviceSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance, maxMs: 20 });
  await expect(sp.say(line('멈춘 음성'))).resolves.toBeUndefined();
  const pending = sp.say(line('또'));
  sp.cancel();
  await expect(pending).resolves.toBeUndefined();
  expect((s.synth.cancel as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(0);
});

test('speaker: unlock은 제스처 안에서 소리 없는 발화를 한 번 한다, speak가 던져도 say는 끝난다', async () => {
  const s = setup([voice('ko-KR', true)]);
  const sp = createDeviceSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  sp.unlock();
  expect(s.spoken).toHaveLength(1);
  expect(s.spoken[0]!.volume).toBe(0);
  expect(s.spoken[0]!.lang).toBe('ko-KR');
  (s.synth.speak as ReturnType<typeof vi.fn>).mockImplementation(() => { throw new Error('boom'); });
  await expect(sp.say(line('안녕'))).resolves.toBeUndefined();
});

test('speaker: 말할 글자가 없으면 아무것도 하지 않는다', async () => {
  const s = setup([voice('ko-KR', true)]);
  const sp = createDeviceSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  await sp.say(line('  '));
  expect(s.spoken).toHaveLength(0);
});

test('speaker: 연달아 say해도 앞 말을 끊지 않고 순서대로 줄을 서며, cancel은 그때만 부른다', async () => {
  const s = setup([voice('ko-KR', true)], 'never');
  const sp = createDeviceSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  const order: string[] = [];
  const a = sp.say(line('여덟')).then(() => order.push('a'));
  const b = sp.say(line('모두 몇 개일까?')).then(() => order.push('b'));
  expect(s.spoken.map((u) => u.text)).toEqual(['여덟', '모두 몇 개일까?']);
  expect((s.synth.cancel as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0); // 앞 말을 끊지 않는다
  s.spoken[0]!.onend?.();
  await a;
  expect(order).toEqual(['a']); // 첫 말이 끝났을 때 두 번째는 아직 진행 중
  sp.cancel();
  await b;
  expect(order).toEqual(['a', 'b']);
  expect((s.synth.cancel as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
});

test('speaker: cancel은 대기 중인 모든 say를 끝낸다', async () => {
  const s = setup([voice('ko-KR', true)], 'never');
  const sp = createDeviceSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  const all = Promise.all([sp.say(line('하나')), sp.say(line('둘')), sp.say(line('셋'))]);
  sp.cancel();
  await expect(all).resolves.toEqual([undefined, undefined, undefined]);
});

// ---- 목소리 고르기 묶음(createSpeaker) ----
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const tick = async (n = 4): Promise<void> => { for (let i = 0; i < n; i++) await sleep(0); };

function fakeDevice(): DeviceSpeaker & { said: string[]; cancelled: number; unlocked: number; hold: Array<() => void>; holdSay: boolean } {
  const d = {
    available: true,
    said: [] as string[],
    cancelled: 0,
    unlocked: 0,
    hold: [] as Array<() => void>,
    holdSay: false,
    say(l: RenderedLine): Promise<void> {
      d.said.push(l.speech);
      return d.holdSay ? new Promise<void>((r) => d.hold.push(r)) : Promise.resolve();
    },
    cancel(): void { d.cancelled += 1; for (const r of d.hold.splice(0)) r(); },
    unlock(): void { d.unlocked += 1; },
  };
  return d;
}

interface FakeClips extends ClipPlayer { plays: string[]; loads: string[]; held: Array<{ key: string; end: () => void; fail: (e: Error) => void }>; stops: number; prefetched: string[][]; loadImpl: (key: string) => Promise<void>; playMode: 'hold' | 'instant' }
function fakeClips(has: string[], playMode: 'hold' | 'instant' = 'instant'): FakeClips {
  const c: FakeClips = {
    plays: [], loads: [], held: [], stops: 0, prefetched: [], playMode,
    loadImpl: () => Promise.resolve(),
    has: (k) => has.includes(k),
    load: (k) => { c.loads.push(k); return c.loadImpl(k); },
    play: (k, onStart) => {
      c.plays.push(k);
      onStart?.();
      if (c.playMode === 'instant') return Promise.resolve();
      return new Promise<void>((resolve, reject) => { c.held.push({ key: k, end: resolve, fail: reject }); });
    },
    prefetch: (keys) => { c.prefetched.push(keys); },
    stop: () => { c.stops += 1; for (const h of c.held.splice(0)) h.end(); },
    unlock: vi.fn(),
    lastCacheStatus: () => 'HIT',
  };
  return c;
}

test('speaker off: say·count에서 TTS·클립 호출 0, count 박자는 highlightMs', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['하나']);
  const sp = createSpeaker({ choice: 'off', device, clips, highlightMs: 15 });
  await sp.say(line('안녕'));
  sp.unlock();
  sp.prefetch(['하나']);
  const beat = sp.count(['하나', '둘']);
  const t0 = Date.now();
  await beat(0);
  expect(Date.now() - t0).toBeGreaterThanOrEqual(12);
  await beat(1);
  expect(device.said).toEqual([]);
  expect(device.unlocked).toBe(0);
  expect(clips.plays).toEqual([]);
  expect(clips.prefetched).toEqual([]);
  expect(sp.available).toBe(false);
  expect(sp.lastLatencyMs()).toBeNull();
});

test('speaker device: say는 같은 동기 구간에서 device.say, count는 첫 박자에 낱말을 ", "로 한 번 읽고 박자는 highlightMs', async () => {
  const device = fakeDevice();
  const sp = createSpeaker({ choice: 'device', device, highlightMs: 10 });
  void sp.say(line('열 하나'));
  expect(device.said).toEqual(['열 하나']); // await 없이 바로(iOS 제스처)
  const beat = sp.count(['하나', '둘', '셋']);
  await beat(0);
  await beat(1);
  await beat(2);
  expect(device.said).toEqual(['열 하나', '하나, 둘, 셋']);
  expect(sp.available).toBe(true);
  sp.unlock();
  sp.cancel();
  expect(device.unlocked).toBe(1);
  expect(device.cancelled).toBe(1);
});

test('speaker: 설치되지 않은 팩 id(clips 없음)면 device로 동작', async () => {
  const device = fakeDevice();
  const sp = createSpeaker({ choice: 'ghost-pack', device, clips: null, highlightMs: 5 });
  await sp.say(line('안녕'));
  await sp.count(['하나'])(0);
  expect(device.said).toEqual(['안녕', '하나']);
});

test('speaker 팩: 키가 있으면 clip.play만, 없으면 TTS (키는 speechKey로 맞춘다)', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['열 하나']);
  const sp = createSpeaker({ choice: 'mom', sentenceGapMs: 0, device, clips });
  await sp.say(line('  열   하나 '));
  expect(clips.plays).toEqual(['열 하나']);
  expect(device.said).toEqual([]);
  await sp.say(line('클립 없는 말'));
  expect(clips.plays).toEqual(['열 하나']);
  expect(device.said).toEqual(['클립 없는 말']);
  expect(sp.lastLatencyMs()).not.toBeNull();
  expect(sp.lastCacheStatus()).toBe('HIT');
  expect(sp.available).toBe(true);
});

test('speaker 팩: clip.play가 reject하면 그 문장은 TTS로 읽고 throw 없음, load가 reject해도 같다', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나'], 'hold');
  const sp = createSpeaker({ choice: 'mom', sentenceGapMs: 0, device, clips });
  const a = sp.say(line('가'));
  await tick();
  clips.held[0]!.fail(new Error('decode'));
  await expect(a).resolves.toBeUndefined();
  expect(device.said).toEqual(['가']);
  clips.loadImpl = () => Promise.reject(new Error('404'));
  await expect(sp.say(line('나'))).resolves.toBeUndefined();
  expect(device.said).toEqual(['가', '나']);
});

test('speaker 팩: say 두 번 → 두 번째는 첫 번째가 끝난 뒤 시작, cancel은 재생을 멈추고 대기 say를 모두 끝낸다', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나', '다'], 'hold');
  const sp = createSpeaker({ choice: 'mom', sentenceGapMs: 0, device, clips });
  const a = sp.say(line('가'));
  const b = sp.say(line('나'));
  const c = sp.say(line('다'));
  await tick();
  expect(clips.plays).toEqual(['가']);
  clips.held[0]!.end();
  await a;
  await tick();
  expect(clips.plays).toEqual(['가', '나']);
  sp.cancel();
  await expect(Promise.all([b, c])).resolves.toEqual([undefined, undefined]);
  await tick();
  expect(clips.plays).toEqual(['가', '나']); // 취소된 '다'는 시작하지 않는다
  expect(clips.stops).toBe(1);
  expect(device.cancelled).toBe(1);
  void sp.say(line('가')); // cancel 뒤의 새 say는 바로 줄에 선다
  await tick();
  expect(clips.plays).toEqual(['가', '나', '가']);
});

test('speaker 팩: count 박자 i는 낱말 i 클립이 끝나고 wordGapMs 뒤 resolve, say 바로 뒤 count는 겹치지 않는다', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['같이 세어 볼까?', '하나', '둘'], 'hold');
  const sp = createSpeaker({ choice: 'mom', sentenceGapMs: 0, device, clips, wordGapMs: 30 });
  const intro = sp.say(line('같이 세어 볼까?'));
  const beat = sp.count(['하나', '둘']);
  let b0 = false;
  const p0 = beat(0).then(() => { b0 = true; });
  await tick();
  expect(clips.plays).toEqual(['같이 세어 볼까?']); // 첫 낱말은 say가 끝난 뒤
  clips.held.at(-1)!.end();
  await intro;
  await tick();
  expect(clips.plays).toEqual(['같이 세어 볼까?', '하나']);
  expect(b0).toBe(false);
  const t0 = Date.now();
  clips.held.at(-1)!.end();
  await p0;
  expect(Date.now() - t0).toBeGreaterThanOrEqual(25);
  const p1 = beat(1);
  await tick();
  expect(clips.plays.at(-1)).toBe('둘');
  clips.held.at(-1)!.end();
  await p1;
  expect(device.said).toEqual([]);
});

test('speaker 팩: 낱말이 하나라도 클립에 없으면 count는 device 방식(첫 박자에 한 번 읽기, 박자는 highlightMs)', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['하나']);
  const sp = createSpeaker({ choice: 'mom', sentenceGapMs: 0, device, clips, highlightMs: 5, wordGapMs: 500 });
  const beat = sp.count(['하나', '둘']);
  const t0 = Date.now();
  await beat(0);
  await beat(1);
  expect(Date.now() - t0).toBeLessThan(400);
  expect(device.said).toEqual(['하나, 둘']);
  expect(clips.plays).toEqual([]);
});

test('speaker 팩: cancel 뒤에는 앞서 만든 박자 함수가 조용하다(클립도 TTS도 없음)', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['하나', '둘'], 'hold');
  const sp = createSpeaker({ choice: 'mom', sentenceGapMs: 0, device, clips, highlightMs: 5, wordGapMs: 5 });
  const beat = sp.count(['하나', '둘']);
  const p0 = beat(0);
  await tick();
  sp.cancel();
  await p0;
  await beat(1);
  await tick();
  expect(clips.plays).toEqual(['하나']);
  expect(device.said).toEqual([]);
});

test('speaker 팩: 받는 중인 클립은 loadTimeoutMs까지 기다려 재생, 넘으면 TTS, 늦게 도착한 클립은 재생하지 않는다', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나']);
  let release: () => void = () => {};
  clips.loadImpl = (k) => (k === '가' ? new Promise<void>((r) => { release = r; }) : Promise.resolve());
  const sp = createSpeaker({ choice: 'mom', sentenceGapMs: 0, device, clips, loadTimeoutMs: 40 });
  // 시간 안에 도착
  const a = sp.say(line('가'));
  await sleep(10);
  release();
  await a;
  expect(clips.plays).toEqual(['가']);
  expect(device.said).toEqual([]);
  // 시간 초과
  clips.loadImpl = () => new Promise<void>((r) => { release = r; });
  const b = sp.say(line('나'));
  await b;
  expect(device.said).toEqual(['나']);
  release();
  await tick();
  expect(clips.plays).toEqual(['가']);
});

test('speaker 팩: prefetch·unlock·cancel을 클립 쪽과 device 쪽에 전한다', () => {
  const device = fakeDevice();
  const clips = fakeClips([]);
  const sp = createSpeaker({ choice: 'mom', sentenceGapMs: 0, device, clips });
  sp.prefetch([' 하나 ', '둘']);
  expect(clips.prefetched).toEqual([['하나', '둘']]);
  sp.unlock();
  expect(clips.unlock).toHaveBeenCalledTimes(1);
  expect(device.unlocked).toBe(1);
});

test('speaker 팩: lastLatencyMs는 이 문장 차례가 시작된 때부터 소리 시작 직전까지(앞 클립을 기다린 시간은 뺀다)', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나'], 'hold');
  const sp = createSpeaker({ choice: 'mom', sentenceGapMs: 0, device, clips });
  const a = sp.say(line('가'));
  const b = sp.say(line('나')); // 가가 끝나기를 기다린다
  await tick();
  await sleep(80); // 앞 클립이 재생되는 시간
  clips.held[0]!.end();
  await a;
  clips.loadImpl = () => sleep(25); // 나를 받는 데 걸리는 시간
  await sleep(60);
  clips.held.at(-1)!.end();
  await b;
  const ms = sp.lastLatencyMs()!;
  expect(ms).toBeGreaterThanOrEqual(0);
  expect(ms).toBeLessThan(70); // 앞 클립 대기 80ms 이상이 들어가지 않는다
});

// ---- 문장 사이 쉼(T26) ----
test('speaker 팩: 두 번째 클립은 첫 클립이 끝나고 sentenceGapMs 뒤에 시작', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나'], 'hold');
  const sp = createSpeaker({ choice: 'mom', device, clips, sentenceGapMs: 80 });
  const a = sp.say(line('가'));
  const b = sp.say(line('나'));
  await tick();
  clips.held[0]!.end();
  const endedAt = Date.now();
  await a;
  await sleep(30);
  expect(clips.plays).toEqual(['가']); // 아직 쉬는 중
  await sleep(120);
  expect(clips.plays).toEqual(['가', '나']);
  expect(Date.now() - endedAt).toBeGreaterThanOrEqual(75);
  clips.held.at(-1)!.end();
  await b;
});

test('speaker 팩: 앞 클립이 끝난 지 오래면 기다리지 않고 바로 시작(첫 문장 지연 0)', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나']);
  let t = 0;
  const sp = createSpeaker({ choice: 'mom', device, clips, sentenceGapMs: 5000, now: () => t });
  void sp.say(line('가')); // 처음엔 앞 클립이 없다
  await tick();
  expect(clips.plays).toEqual(['가']);
  t = 6000; // 끝난 지 5초 넘음
  void sp.say(line('나'));
  await tick();
  expect(clips.plays).toEqual(['가', '나']);
});

test('speaker 팩: lastLatencyMs에 쉼이 들어가지 않음', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나']);
  const sp = createSpeaker({ choice: 'mom', device, clips, sentenceGapMs: 150 });
  await sp.say(line('가'));
  await sp.say(line('나')); // 150ms 쉬고 시작
  expect(clips.plays).toEqual(['가', '나']);
  expect(sp.lastLatencyMs()!).toBeLessThan(100);
});

test('speaker 팩: count 첫 낱말도 앞 문장 뒤 쉼을 지키고, 낱말 사이는 wordGapMs만', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['소개', '하나', '둘']);
  const sp = createSpeaker({ choice: 'mom', device, clips, sentenceGapMs: 100, wordGapMs: 10 });
  await sp.say(line('소개'));
  const beat = sp.count(['하나', '둘']);
  const at = Date.now();
  await beat(0);
  expect(Date.now() - at).toBeGreaterThanOrEqual(95);
  const w = Date.now();
  await beat(1);
  expect(Date.now() - w).toBeLessThan(80); // 낱말 사이에 문장 쉼이 끼지 않는다
});

test('speaker 팩: 묶음 시작(groupStarts) 앞 낱말 뒤에는 wordGapMs에 sentenceGapMs를 더해 쉰다(귀로 구분되는 쉼)', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['하나', '둘', '셋']);
  const sp = createSpeaker({ choice: 'mom', device, clips, sentenceGapMs: 150, wordGapMs: 100 });
  const beat = sp.count(['하나', '둘', '셋'], [2]);
  const first = Date.now();
  await beat(0); // 하나 → 다음은 같은 묶음: wordGapMs만
  const within = Date.now() - first;
  expect(within).toBeGreaterThanOrEqual(95);
  expect(within).toBeLessThan(200);
  const w = Date.now();
  await beat(1); // 둘 → 다음이 묶음 시작
  expect(Date.now() - w).toBeGreaterThanOrEqual(245);
  const x = Date.now();
  await beat(2);
  expect(Date.now() - x).toBeLessThan(200);
  expect(clips.plays).toEqual(['하나', '둘', '셋']);
});

test('speaker device: 묶음마다 따로 읽는다(둘로 나눠 say), 뒤 묶음은 앞 묶음 읽기가 끝나고 sentenceGapMs 뒤 시작, 강조 박자가 그에 맞춘다', async () => {
  const device = fakeDevice();
  device.holdSay = true;
  const sp = createSpeaker({ choice: 'device', device, highlightMs: 5, sentenceGapMs: 120 });
  const beat = sp.count(['하나', '둘', '셋', '넷'], [2]);
  await beat(0);
  expect(device.said).toEqual(['하나, 둘']);
  let released = false;
  let b1Done = false;
  const p1 = beat(1).then(() => { b1Done = true; });
  await sleep(40);
  expect(b1Done).toBe(false); // 앞 묶음 읽기가 끝나기 전에는 강조가 뒤 묶음으로 넘어가지 않는다
  expect(device.said).toEqual(['하나, 둘']);
  device.hold.shift()!();
  released = true;
  const t = Date.now();
  await p1;
  expect(released).toBe(true);
  expect(Date.now() - t).toBeGreaterThanOrEqual(115); // 읽기가 끝난 뒤 sentenceGapMs
  const p2 = beat(2);
  expect(device.said).toEqual(['하나, 둘', '셋, 넷']); // 뒤 묶음 강조와 함께 읽기 시작
  await p2;
  device.hold.shift()!();
  await beat(3);
});

test('speaker device: groupStarts가 없으면 한 번에 읽고 박자는 highlightMs뿐', async () => {
  const device = fakeDevice();
  const sp = createSpeaker({ choice: 'device', device, highlightMs: 5, sentenceGapMs: 500 });
  const beat = sp.count(['하나', '둘', '셋']);
  const t = Date.now();
  for (const i of [0, 1, 2]) await beat(i);
  expect(Date.now() - t).toBeLessThan(200);
  expect(device.said).toEqual(['하나, 둘, 셋']);
});

test('speaker 팩 → 기기 음성으로 물러난 경우(클립 없음)에도 묶음마다 따로 읽고 쉰다', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['하나']); // 둘·셋은 팩에 없다
  const sp = createSpeaker({ choice: 'mom', device, clips, highlightMs: 5, sentenceGapMs: 120, wordGapMs: 5 });
  const beat = sp.count(['하나', '둘', '셋'], [1]);
  const t = Date.now();
  await beat(0); // 묶음 끝: 읽기가 끝나고 sentenceGapMs 쉰다
  expect(Date.now() - t).toBeGreaterThanOrEqual(115);
  expect(device.said).toEqual(['하나']);
  await beat(1);
  await tick();
  expect(device.said).toEqual(['하나', '둘, 셋']);
  await beat(2);
  expect(clips.plays).toEqual([]);
});

test('speaker 팩: 쉼 도중 cancel하면 그 클립은 시작하지 않고 새 say는 막히지 않는다', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나', '다']);
  const sp = createSpeaker({ choice: 'mom', device, clips, sentenceGapMs: 100 });
  await sp.say(line('가'));
  const b = sp.say(line('나'));
  await sleep(20);
  sp.cancel();
  await b;
  void sp.say(line('다'));
  await tick();
  expect(clips.plays).toEqual(['가']); // 다는 쉼(남은 시간) 뒤에 시작
  await sleep(150);
  expect(clips.plays).toEqual(['가', '다']);
});

test('speaker 팩: setGaps로 지금 speaker의 쉼을 바꾼다(범위 밖은 0 이상으로 자른다)', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나']);
  const sp = createSpeaker({ choice: 'mom', device, clips, sentenceGapMs: 5000 });
  await sp.say(line('가'));
  sp.setGaps({ sentenceGapMs: 0 });
  const at = Date.now();
  await sp.say(line('나'));
  expect(Date.now() - at).toBeLessThan(80);
  sp.setGaps({ sentenceGapMs: -10, wordGapMs: -1 });
  const negAt = Date.now();
  await sp.say(line('가')); // 음수는 0으로 잘려 앞 클립 뒤 쉼 없이 바로 시작한다(5000이 남아 있지 않다)
  await sp.say(line('나'));
  expect(Date.now() - negAt).toBeLessThan(80);
  expect(clips.plays.slice(-2)).toEqual(['가', '나']);
});

test('speaker 기기 음성·끔·설치 안 된 팩: sentenceGapMs 영향 없음', async () => {
  for (const choice of ['device', 'off', 'mom']) {
    const device = fakeDevice();
    const sp = createSpeaker({ choice, device, clips: null, sentenceGapMs: 400 });
    const at = Date.now();
    await sp.say(line('가'));
    await sp.say(line('나'));
    expect(Date.now() - at).toBeLessThan(150);
    expect(sp.hasClips(['가'])).toBe(false);
  }
});

test('speaker 팩: hasClips는 모든 문장이 팩에 있을 때만 true', () => {
  const sp = createSpeaker({ choice: 'mom', device: fakeDevice(), clips: fakeClips(['가', '나']) });
  expect(sp.hasClips(['가', '나'])).toBe(true);
  expect(sp.hasClips(['가', '없음'])).toBe(false);
});

test('speaker 팩: 옵션이 없으면 기본 쉼은 문장 600ms, 낱말 550ms', async () => {
  const device = fakeDevice();
  const clips = fakeClips(['가', '나', '하나', '둘']);
  const sp = createSpeaker({ choice: 'mom', device, clips });
  await sp.say(line('가'));
  const at = Date.now();
  await sp.say(line('나'));
  expect(Date.now() - at).toBeGreaterThanOrEqual(550);
  const beat = sp.count(['하나', '둘']);
  await beat(0);
  const w = Date.now();
  await beat(1);
  expect(Date.now() - w).toBeGreaterThanOrEqual(520); // 앞 낱말 뒤 wordGapMs(550)
});
