import { expect, test, vi } from 'vitest';
import { ApiError, AuthExpiredError, createApi, REQUEST_TIMEOUT_MS } from '../../src/client/api.js';

type Spec = { status?: number; type?: ResponseType; ct?: string | null; body?: string; redirected?: boolean };
function fakeFetch(spec: Spec, log: Array<{ url: string; init: RequestInit }> = []): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    log.push({ url, init });
    const headers = new Headers();
    if (spec.ct !== null) headers.set('content-type', spec.ct ?? 'application/json');
    return {
      status: spec.status ?? 200,
      ok: (spec.status ?? 200) < 300,
      type: spec.type ?? 'basic',
      redirected: spec.redirected ?? false,
      headers,
      text: async () => spec.body ?? '{}',
    } as unknown as Response;
  }) as unknown as typeof fetch;
}

test('api: 응답이 리다이렉트·HTML·401/403이면 AuthExpiredError', async () => {
  const cases: Spec[] = [
    { status: 0, type: 'opaqueredirect', ct: null },
    { status: 302, ct: null },
    { status: 200, ct: 'text/html; charset=utf-8', body: '<html>로그인</html>' },
    { status: 401, ct: 'text/html', body: '<html>' },
    { status: 403, ct: null, body: '' },
    { status: 200, redirected: true },
  ];
  for (const c of cases) {
    const api = createApi('', { fetch: fakeFetch(c) });
    await expect(api.profiles()).rejects.toBeInstanceOf(AuthExpiredError);
  }
});

test('api: 우리 서버가 보낸 JSON 401/403/423은 ApiError(로그인 만료가 아니다)', async () => {
  const api = createApi('', { fetch: fakeFetch({ status: 401, body: '{"remaining":3}' }) });
  const e = await api.pinVerify('1234').catch((x: unknown) => x);
  expect(e).toBeInstanceOf(ApiError);
  expect(e).toMatchObject({ status: 401, body: { remaining: 3 } });
  const locked = await createApi('', { fetch: fakeFetch({ status: 423, body: '{"retryAfterSec":60}' }) }).pinVerify('1234').catch((x: unknown) => x);
  expect(locked).toMatchObject({ status: 423, body: { retryAfterSec: 60 } });
  const forbidden = await createApi('', { fetch: fakeFetch({ status: 403, body: '{"error":"부모 확인이 필요합니다"}' }) }).summary('x').catch((x: unknown) => x);
  expect(forbidden).toBeInstanceOf(ApiError);
});

test('api: 프록시의 HTML 502는 로그인 만료가 아니라 ApiError', async () => {
  const e = await createApi('', { fetch: fakeFetch({ status: 502, ct: 'text/html', body: 'bad gateway' }) }).profiles().catch((x: unknown) => x);
  expect(e).toBeInstanceOf(ApiError);
  expect(e).not.toBeInstanceOf(AuthExpiredError);
});

test('api: 요청 모양 — redirect manual, 부모 토큰 헤더, JSON 본문, 204는 빈 값', async () => {
  const log: Array<{ url: string; init: RequestInit }> = [];
  const api = createApi('/base', { fetch: fakeFetch({ status: 201, body: '{"id":"p1"}' }, log), device: 'ipad' });
  const r = await api.createProfile('tok', { name: '가', icon: 'bear', defaults: { voice: true, interaction: 'drag' } });
  expect(r).toEqual({ id: 'p1' });
  expect(log[0]!.url).toBe('/base/api/profiles');
  expect(log[0]!.init.redirect).toBe('manual');
  expect(log[0]!.init.method).toBe('POST');
  const h = new Headers(log[0]!.init.headers);
  expect(h.get('x-parent-token')).toBe('tok');
  expect(h.get('content-type')).toBe('application/json');
  expect(JSON.parse(log[0]!.init.body as string)).toEqual({ name: '가', icon: 'bear', defaults: { voice: true, interaction: 'drag' } });

  const none = createApi('', { fetch: fakeFetch({ status: 204, ct: null, body: '' }) });
  await expect(none.perf({ msToMenu: 12, device: 'other', ts: '2026-12-10T10:00:00.000Z' })).resolves.toBeUndefined();
});

test('api: 나머지 경로 주소와 방식', async () => {
  const log: Array<{ url: string; init: RequestInit }> = [];
  const api = createApi('', { fetch: fakeFetch({ body: '{"token":"t","expiresInSec":600}' }, log), device: 'android' });
  await api.health();
  await api.content();
  await api.pinStatus();
  await api.pinSetup('1234');
  await api.pinVerify('1234');
  await api.progress('p/1');
  await api.postEvents('p1', []);
  await api.updateProfile('t', 'p1', { name: '나' });
  await api.updateSettings('t', 'p1', { interaction: 'tap' });
  await api.confirm('t', 'p1', 'math.b2.s2');
  await api.summary('t');
  await api.updateVoice('p1', 'off');
  await api.voices();
  await api.voiceIndex('mom/1');
  expect(log.map((l) => `${l.init.method ?? 'GET'} ${l.url}`)).toEqual([
    'GET /api/health',
    'GET /api/content',
    'GET /api/pin/status',
    'POST /api/pin/setup',
    'POST /api/pin/verify',
    'GET /api/profiles/p%2F1/progress',
    'POST /api/profiles/p1/events',
    'PUT /api/profiles/p1',
    'PUT /api/profiles/p1/settings',
    'POST /api/profiles/p1/steps/math.b2.s2/confirm',
    'GET /api/parent/summary',
    'PUT /api/profiles/p1/voice',
    'GET /api/voices',
    'GET /api/voices/mom%2F1/index',
  ]);
  expect(new Headers(log[9]!.init.headers).get('x-device')).toBe('android');
});

test('api: achievements는 GET /api/profiles/:id/achievements', async () => {
  const log: Array<{ url: string; init: RequestInit }> = [];
  const api = createApi('', { fetch: fakeFetch({ body: '{"bookIds":["math.b1"]}' }, log) });
  expect(await api.achievements('a b')).toEqual({ bookIds: ['math.b1'] });
  expect(log[0]!.url).toBe('/api/profiles/a%20b/achievements');
  expect(log[0]!.init.method).toBe('GET');
});

test('api: 응답이 timeoutMs 안에 오지 않으면 요청을 끊고 던진다(AuthExpired 아님), signal을 넘긴다', async () => {
  vi.useFakeTimers();
  try {
    const seen: AbortSignal[] = [];
    const hanging = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        seen.push(init.signal as AbortSignal);
        (init.signal as AbortSignal).addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })) as unknown as typeof fetch;
    const api = createApi('', { fetch: hanging, timeoutMs: 5000 });
    const result = api.postEvents('p1', []).catch((x: unknown) => x);
    await vi.advanceTimersByTimeAsync(4999);
    expect(seen[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const e = await result;
    expect(seen[0]?.aborted).toBe(true);
    expect(e).toBeInstanceOf(DOMException);
    expect(e).not.toBeInstanceOf(AuthExpiredError);
  } finally {
    vi.useRealTimers();
  }
});

test('api: 기본 제한 시간은 10초, 응답이 오면 타이머를 남기지 않는다', async () => {
  vi.useFakeTimers();
  try {
    expect(REQUEST_TIMEOUT_MS).toBe(10_000);
    const api = createApi('', { fetch: fakeFetch({ body: '[]' }) });
    await api.profiles();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
