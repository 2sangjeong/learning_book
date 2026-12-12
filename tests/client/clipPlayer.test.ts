import { expect, test, vi } from 'vitest';
import { audioSessionStatus, createClipPlayer, createSharedAudio, preferPlaybackSession, type AudioContextLike } from '../../src/client/clipPlayer.js';

interface FakeSource { buffer: unknown; onended: (() => void) | null; connect: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }
function fakeAudio(opts: { decodeFails?: boolean; hold?: boolean; state?: string; duration?: number } = {}) {
  const sources: FakeSource[] = [];
  let decoded = 0;
  const ctx = {
    state: opts.state ?? 'running',
    destination: {},
    resume: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async () => {
      if (opts.decodeFails) throw new Error('bad audio');
      return { duration: opts.duration ?? 0.01, id: decoded++ };
    }),
    createBuffer: vi.fn(() => ({ duration: 0 })),
    createBufferSource: vi.fn(() => {
      const s: FakeSource = {
        buffer: null,
        onended: null,
        connect: vi.fn(),
        start: vi.fn(() => { if (!opts.hold) setTimeout(() => s.onended?.(), 1); }),
        stop: vi.fn(),
      };
      sources.push(s);
      return s;
    }),
  };
  return { ctx: ctx as unknown as AudioContextLike, raw: ctx, sources };
}

function fakeFetch(status = 200, cache: string | null = 'HIT') {
  const calls: string[] = [];
  const fetchFn = vi.fn(async (url: string) => {
    calls.push(url);
    const headers: Record<string, string> = {};
    if (cache !== null) headers['cf-cache-status'] = cache;
    return new Response(new Uint8Array([1, 2, 3]), { status, headers });
  });
  return { fetch: fetchFn as unknown as typeof fetch, calls };
}

const INDEX = { 하나: 'aaaaaaaaaaaaaaaa.m4a', 둘: 'bbbbbbbbbbbbbbbb.m4a', 셋: 'cccccccccccccccc.m4a' };

test('clipPlayer: 같은 파일은 fetch 1번(동시 요청도), URL은 /api/voices/<팩>/clips/<파일>, has는 색인 기준', async () => {
  const a = fakeAudio();
  const f = fakeFetch();
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: f.fetch, audio: a.ctx });
  expect(p.has('하나')).toBe(true);
  expect(p.has('없는 말')).toBe(false);
  expect(p.has('toString')).toBe(false);
  await Promise.all([p.play('하나'), p.play('하나'), p.load?.('하나')]);
  await p.play('하나');
  expect(f.calls).toEqual(['/api/voices/mom/clips/aaaaaaaaaaaaaaaa.m4a']);
  expect(a.raw.decodeAudioData).toHaveBeenCalledTimes(1);
  expect(a.sources.length).toBe(3);
  expect(a.sources[0]!.connect).toHaveBeenCalledWith(a.raw.destination);
});

test('clipPlayer: LRU cacheSize를 넘으면 오래된 버퍼를 버린다(다시 쓰면 다시 받는다)', async () => {
  const a = fakeAudio();
  const f = fakeFetch();
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: f.fetch, audio: a.ctx, cacheSize: 2 });
  await p.play('하나');
  await p.play('둘');
  await p.play('하나'); // 하나를 최근으로 만든다 → 가장 오래된 것은 둘
  await p.play('셋'); // 둘을 버린다
  expect(f.calls).toHaveLength(3);
  await p.play('하나'); // 아직 있다
  expect(f.calls).toHaveLength(3);
  await p.play('둘'); // 버려졌으므로 다시 받는다
  expect(f.calls).toHaveLength(4);
});

test('clipPlayer: 디코딩 실패·404·모르는 키 → play reject, 다음에 다시 시도할 수 있다', async () => {
  const bad = fakeAudio({ decodeFails: true });
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch().fetch, audio: bad.ctx });
  await expect(p.play('하나')).rejects.toThrow();
  await expect(p.play('없는 말')).rejects.toThrow();
  const missing = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch(404).fetch, audio: fakeAudio().ctx });
  await expect(missing.play('하나')).rejects.toThrow();
  const f = fakeFetch();
  const ok = createClipPlayer({ packId: 'mom', index: INDEX, fetch: f.fetch, audio: fakeAudio().ctx });
  await expect(ok.play('하나')).resolves.toBeUndefined();
});

test('clipPlayer: 응답의 cf-cache-status를 lastCacheStatus로 기억(없으면 null 유지)', async () => {
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch(200, 'MISS').fetch, audio: fakeAudio().ctx });
  expect(p.lastCacheStatus?.()).toBeNull();
  await p.play('하나');
  expect(p.lastCacheStatus?.()).toBe('MISS');
  const none = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch(200, null).fetch, audio: fakeAudio().ctx });
  await none.play('하나');
  expect(none.lastCacheStatus?.()).toBeNull();
});

test('clipPlayer: prefetch는 받기만 하고(소리 0) 실패해도 던지지 않으며, 모르는 키는 건너뛴다', async () => {
  const a = fakeAudio();
  const f = fakeFetch();
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: f.fetch, audio: a.ctx });
  p.prefetch(['하나', '둘', '없는 말']);
  await p.load?.('하나');
  await p.load?.('둘');
  expect(f.calls).toHaveLength(2);
  expect(a.sources).toHaveLength(0);
  const bad = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch(500).fetch, audio: a.ctx });
  expect(() => bad.prefetch(['하나'])).not.toThrow();
  await new Promise((r) => setTimeout(r, 5));
});

test('clipPlayer: stop은 재생 중인 클립을 멈추고 play를 끝낸다, 받는 도중 stop하면 재생하지 않는다', async () => {
  const a = fakeAudio({ hold: true });
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch().fetch, audio: a.ctx });
  const playing = p.play('하나');
  await vi.waitFor(() => expect(a.sources).toHaveLength(1));
  p.stop();
  await playing;
  expect(a.sources[0]!.stop).toHaveBeenCalled();
  const early = p.play('둘');
  p.stop();
  await early;
  expect(a.sources).toHaveLength(1);
});

test('clipPlayer: 끝 알림이 오지 않아도 길이+여유 뒤에는 끝난다(watchdog)', async () => {
  const a = fakeAudio({ hold: true, duration: 0 });
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch().fetch, audio: a.ctx, deadlineSlackMs: 10 });
  await expect(p.play('하나')).resolves.toBeUndefined();
});

test('clipPlayer: 오디오가 잠겨(suspended) 있고 풀리지 않으면 play reject(→ 기기 음성)', async () => {
  const a = fakeAudio({ state: 'suspended' });
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch().fetch, audio: a.ctx, resumeDeadlineMs: 10 });
  await expect(p.play('하나')).rejects.toThrow();
  expect(a.raw.resume).toHaveBeenCalled();
  expect(a.sources).toHaveLength(0);
});

test('clipPlayer: unlock은 resume 한 번 + 무음 버퍼 재생, 던지지 않는다', () => {
  const a = fakeAudio();
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch().fetch, audio: a.ctx });
  p.unlock();
  expect(a.raw.resume).toHaveBeenCalledTimes(1);
  expect(a.sources).toHaveLength(1);
  expect(a.sources[0]!.start).toHaveBeenCalled();
  a.raw.resume.mockImplementation(() => { throw new Error('x'); });
  expect(() => p.unlock()).not.toThrow();
});

test('clipPlayer: onStart는 받기·오디오 풀기를 마친 뒤 source.start 바로 앞에서 한 번 불리고, 받기가 실패하면 불리지 않는다', async () => {
  const a = fakeAudio({ state: 'suspended' });
  a.raw.resume.mockImplementation(async () => { a.raw.state = 'running'; });
  const order: string[] = [];
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch().fetch, audio: a.ctx });
  a.raw.createBufferSource.mockImplementationOnce(() => {
    const s = { buffer: null, onended: null as null | (() => void), connect: vi.fn(), stop: vi.fn(), start: vi.fn(() => { order.push('start'); setTimeout(() => s.onended?.(), 1); }) };
    return s;
  });
  await p.play('하나', () => order.push('onStart'));
  expect(order).toEqual(['onStart', 'start']);
  expect(a.raw.resume).toHaveBeenCalled();
  const bad = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch(404).fetch, audio: fakeAudio().ctx });
  const started = vi.fn();
  await expect(bad.play('하나', started)).rejects.toThrow();
  expect(started).not.toHaveBeenCalled();
});

test('clipPlayer: WebKit의 interrupted 상태도 suspended처럼 풀어 보고, 풀리지 않으면 reject', async () => {
  const a = fakeAudio({ state: 'interrupted' });
  a.raw.resume.mockImplementation(async () => { a.raw.state = 'running'; });
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch().fetch, audio: a.ctx });
  await expect(p.play('하나')).resolves.toBeUndefined();
  expect(a.raw.resume).toHaveBeenCalled();
  expect(a.sources).toHaveLength(1);
  const stuck = fakeAudio({ state: 'interrupted' });
  const q = createClipPlayer({ packId: 'mom', index: INDEX, fetch: fakeFetch().fetch, audio: stuck.ctx, resumeDeadlineMs: 10 });
  await expect(q.play('하나')).rejects.toThrow();
  expect(stuck.sources).toHaveLength(0);
});

function stubAudioContext(closeImpl?: () => Promise<void>) {
  const made: Array<{ state: string; close: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn> }> = [];
  class FakeCtx {
    state = 'running';
    destination = {};
    close = vi.fn(closeImpl ?? (async () => {}));
    resume = vi.fn(async () => {});
    constructor() { made.push(this); }
  }
  vi.stubGlobal('window', { AudioContext: FakeCtx });
  return made;
}

test('createSharedAudio: reset은 지금 컨텍스트를 close하고 버리며 다음 사용에서 새로 만든다', async () => {
  const made = stubAudioContext();
  try {
    const a = createSharedAudio();
    expect(made).toHaveLength(0); // 쓰기 전에는 만들지 않는다
    await a.resume();
    expect(made).toHaveLength(1);
    a.reset?.();
    expect(made[0]!.close).toHaveBeenCalledTimes(1);
    expect(a.state).toBe('suspended'); // 새로 만들기 전
    await a.resume();
    expect(made).toHaveLength(2);
    expect(made[1]!.resume).toHaveBeenCalledTimes(1);
    expect(made[0]!.close).toHaveBeenCalledTimes(1);
    a.reset?.();
    a.reset?.(); // 만들어 둔 것이 없으면 아무것도 하지 않는다
    expect(made[1]!.close).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('createSharedAudio: close가 던지거나 reject해도 reset은 터지지 않는다', async () => {
  const made = stubAudioContext(async () => { throw new Error('closed'); });
  try {
    const a = createSharedAudio();
    await a.resume();
    expect(() => a.reset?.()).not.toThrow();
    made[0]!.close.mockImplementation(() => { throw new Error('sync'); });
    await a.resume();
    expect(() => a.reset?.()).not.toThrow();
    await Promise.resolve();
    expect(made).toHaveLength(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('clipPlayer: 오디오를 reset한 뒤 같은 키 play는 fetch·디코딩을 다시 하지 않고 디코딩해 둔 버퍼를 쓴다', async () => {
  const a = fakeAudio();
  const reset = vi.fn();
  (a.ctx as { reset?: () => void }).reset = reset;
  const f = fakeFetch();
  const p = createClipPlayer({ packId: 'mom', index: INDEX, fetch: f.fetch, audio: a.ctx });
  await p.play('하나');
  (a.ctx as { reset?: () => void }).reset?.();
  await p.play('하나');
  expect(f.calls).toHaveLength(1);
  expect(a.raw.decodeAudioData).toHaveBeenCalledTimes(1);
  expect(a.sources).toHaveLength(2);
  expect(a.sources[1]!.buffer).toBe(a.sources[0]!.buffer);
});

test('preferPlaybackSession: audioSession이 없으면 없음', () => {
  expect(preferPlaybackSession({})).toBe('없음');
  expect(preferPlaybackSession(undefined)).toBe('없음');
  expect(audioSessionStatus()).toBe('없음');
});

test("preferPlaybackSession: type이 auto면 playback으로 바꾸고, 이미 playback이어도(중복 호출) 무해하다", () => {
  const nav = { audioSession: { type: 'auto' } };
  expect(preferPlaybackSession(nav)).toBe('playback');
  expect(nav.audioSession.type).toBe('playback');
  expect(preferPlaybackSession(nav)).toBe('playback');
  expect(audioSessionStatus()).toBe('playback');
});

test('preferPlaybackSession: type 지정이 던져도 던지지 않고 읽은 값을 돌려준다', () => {
  const nav = { audioSession: { get type(): string { return 'auto'; }, set type(_v: string) { throw new Error('거부'); } } };
  expect(() => preferPlaybackSession(nav)).not.toThrow();
  expect(preferPlaybackSession(nav)).toBe('auto');
  const broken = { audioSession: { get type(): string { throw new Error('읽기 거부'); }, set type(_v: string) { throw new Error('거부'); } } };
  expect(preferPlaybackSession(broken)).toBe('오류');
  expect(audioSessionStatus()).toBe('오류');
});

test('createSharedAudio: AudioContext를 만들기 전에 playback으로 지정한다(리셋 뒤 새로 만들 때도)', async () => {
  const order: string[] = [];
  const session = { _t: 'auto', get type(): string { return this._t; }, set type(v: string) { this._t = v; order.push('session:' + v); } };
  class FakeCtx {
    state = 'running';
    destination = {};
    close = vi.fn(async () => {});
    resume = vi.fn(async () => {});
    constructor() { order.push('ctx'); }
  }
  vi.stubGlobal('window', { AudioContext: FakeCtx });
  vi.stubGlobal('navigator', { audioSession: session });
  try {
    const a = createSharedAudio();
    expect(order).toEqual([]);
    await a.resume();
    expect(order).toEqual(['session:playback', 'ctx']);
    a.reset?.();
    session._t = 'auto'; // 시스템이 되돌렸다고 가정
    await a.resume();
    expect(order).toEqual(['session:playback', 'ctx', 'session:playback', 'ctx']);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('clipPlayer.unlock: 제스처 안에서 동기로 playback을 지정한다', () => {
  const nav = { audioSession: { type: 'auto' } };
  vi.stubGlobal('navigator', nav);
  try {
    const a = fakeAudio();
    createClipPlayer({ packId: 'p', index: {}, audio: a.ctx }).unlock();
    expect(nav.audioSession.type).toBe('playback');
  } finally {
    vi.unstubAllGlobals();
  }
});
