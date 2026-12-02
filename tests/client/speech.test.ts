import { expect, test, vi } from 'vitest';
import { createSpeaker } from '../../src/client/speech.js';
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
  const sp = createSpeaker({ enabled: false, synth: s.synth, utterance: s.utterance });
  await sp.say(line('안녕'));
  sp.unlock();
  expect((s.synth.speak as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
});

test('speaker: ko 음성이 없으면 available=false, say는 바로 끝나고 throw 없음', async () => {
  const s = setup([voice('en-US', true)]);
  const sp = createSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  expect(sp.available).toBe(false);
  await expect(sp.say(line('안녕'))).resolves.toBeUndefined();
  expect(s.spoken).toHaveLength(0);
  const none = createSpeaker({ enabled: true, synth: null });
  expect(none.available).toBe(false);
  await expect(none.say(line('안녕'))).resolves.toBeUndefined();
});

test('speaker: localService 음성을 우선', async () => {
  const remote = voice('ko-KR', false, 'remote');
  const local = voice('ko_KR', true, 'local');
  const s = setup([voice('en-US', true), remote, local]);
  const sp = createSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  expect(sp.available).toBe(true);
  await sp.say(line('열 하나'));
  expect(s.spoken).toHaveLength(1);
  expect(s.spoken[0]!.voice).toBe(local);
  expect(s.spoken[0]!.lang).toBe('ko-KR');
  expect(s.spoken[0]!.text).toBe('열 하나');
});

test('speaker: speak는 say를 부른 같은 동기 구간에서 불린다(사용자 제스처 안)', () => {
  const s = setup([voice('ko-KR', true)]);
  const sp = createSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  void sp.say(line('안녕'));
  expect(s.spoken).toHaveLength(1); // await 없이 바로 확인
});

test('speaker: 끝나지 않는 음성도 제한 시간 뒤 끝나고, cancel은 대기 중인 say를 끝낸다', async () => {
  const s = setup([voice('ko-KR', true)], 'never');
  const sp = createSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance, maxMs: 20 });
  await expect(sp.say(line('멈춘 음성'))).resolves.toBeUndefined();
  const pending = sp.say(line('또'));
  sp.cancel();
  await expect(pending).resolves.toBeUndefined();
  expect((s.synth.cancel as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(0);
});

test('speaker: unlock은 제스처 안에서 소리 없는 발화를 한 번 한다, speak가 던져도 say는 끝난다', async () => {
  const s = setup([voice('ko-KR', true)]);
  const sp = createSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  sp.unlock();
  expect(s.spoken).toHaveLength(1);
  expect(s.spoken[0]!.volume).toBe(0);
  expect(s.spoken[0]!.lang).toBe('ko-KR');
  (s.synth.speak as ReturnType<typeof vi.fn>).mockImplementation(() => { throw new Error('boom'); });
  await expect(sp.say(line('안녕'))).resolves.toBeUndefined();
});

test('speaker: 말할 글자가 없으면 아무것도 하지 않는다', async () => {
  const s = setup([voice('ko-KR', true)]);
  const sp = createSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  await sp.say(line('  '));
  expect(s.spoken).toHaveLength(0);
});

test('speaker: 연달아 say해도 앞 말을 끊지 않고 순서대로 줄을 서며, cancel은 그때만 부른다', async () => {
  const s = setup([voice('ko-KR', true)], 'never');
  const sp = createSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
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
  const sp = createSpeaker({ enabled: true, synth: s.synth, utterance: s.utterance });
  const all = Promise.all([sp.say(line('하나')), sp.say(line('둘')), sp.say(line('셋'))]);
  sp.cancel();
  await expect(all).resolves.toEqual([undefined, undefined, undefined]);
});
