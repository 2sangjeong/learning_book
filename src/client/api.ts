// L8 API 호출 묶음. 로그인(Access) 만료는 JSON이 아닌 응답으로 나타나므로 AuthExpiredError로 구분한다.
import type { ContentDoc } from '../content/types.js';
import type { Device, Event } from '../logic/events.js';
import type { ProgressMap } from '../logic/mastery.js';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`API 오류 ${status}`);
    this.name = 'ApiError';
  }
}

/** 로그인이 끝나 API 응답이 로그인 화면(리다이렉트, HTML, 401/403)으로 바뀜. outbox의 기록은 지우지 않는다. */
export class AuthExpiredError extends Error {
  constructor() {
    super('로그인이 만료되었습니다');
    this.name = 'AuthExpiredError';
  }
}

/** voice: 'off' | 'device' | 목소리 팩 id (T23). 예전 boolean은 서버가 'device'로 바꿔 내려준다. */
export interface Settings {
  voice: string;
  interaction: 'drag' | 'tap';
}
/** 새 프로필 기본값. voice를 생략하거나 boolean이면 서버가 'device'로 정한다. */
export interface ProfileDefaults {
  voice?: boolean | string;
  interaction: Settings['interaction'];
}
export interface ProfileInfo {
  id: string;
  name: string;
  icon: string;
  settings: Settings;
}
export interface EventsResult {
  accepted: number;
  duplicates: number;
  rejected: number;
  progress: ProgressMap;
}
export interface SummaryRow {
  profileId: string;
  stepId: string;
  attempts: number;
  helps: number;
  avgMs: number | null;
  completedAt: string | null;
  confirmations: Array<{ ts: string; device: string }>;
}

/** GET /api/voices: 설치된 목소리 팩 */
export interface VoicePackInfo {
  id: string;
  label: string;
  clipCount: number;
}

export interface Api {
  health(): Promise<{ ok: boolean; version: string; stage: string; contentVersion: string }>;
  content(): Promise<ContentDoc>;
  pinStatus(): Promise<{ set: boolean }>;
  pinSetup(pin: string): Promise<void>;
  pinVerify(pin: string): Promise<{ token: string; expiresInSec: number }>;
  profiles(): Promise<ProfileInfo[]>;
  createProfile(token: string, body: { name: string; icon: string; defaults: ProfileDefaults }): Promise<{ id: string }>;
  updateProfile(token: string, id: string, patch: { name?: string; icon?: string }): Promise<void>;
  updateSettings(token: string, id: string, patch: { interaction: Settings['interaction'] }): Promise<void>;
  /** PIN 없이 목소리를 바꾼다(T23). */
  updateVoice(id: string, voice: string): Promise<{ settings: Settings }>;
  /** 설치된 목소리 팩 목록(없으면 []) */
  voices(): Promise<VoicePackInfo[]>;
  /** 팩의 색인: speechKey → 파일 이름 */
  voiceIndex(id: string): Promise<{ id: string; clips: Record<string, string> }>;
  progress(id: string): Promise<ProgressMap>;
  /** 권 완료 카드를 이미 보인 권(book_complete 이벤트가 서버에 있는 권) */
  achievements(id: string): Promise<{ bookIds: string[] }>;
  postEvents(id: string, events: Event[]): Promise<EventsResult>;
  confirm(token: string, id: string, stepId: string): Promise<ProgressMap>;
  summary(token: string): Promise<SummaryRow[]>;
  perf(body: { msToMenu: number; device: Device; ts: string }): Promise<void>;
}

export interface ApiOptions {
  fetch?: typeof fetch;
  device?: Device;
  /** 응답이 이 시간 안에 끝나지 않으면 끊는다(반쯤 열린 연결이 outbox를 영원히 막지 않게). 기본 10초. */
  timeoutMs?: number;
}

export const REQUEST_TIMEOUT_MS = 10_000;

const isJson = (res: Response): boolean => /json/i.test(res.headers.get('content-type') ?? '');

export function createApi(baseUrl = '', opts: ApiOptions = {}): Api {
  const doFetch: typeof fetch = opts.fetch ?? ((...a) => fetch(...a));

  async function request<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
    const headers = new Headers();
    if (body !== undefined) headers.set('content-type', 'application/json');
    if (token !== undefined) headers.set('x-parent-token', token);
    if (opts.device !== undefined) headers.set('x-device', opts.device);
    // redirect:'manual' — 로그인 화면으로 가는 리다이렉트를 따라가면 교차 출처 오류(오프라인과 같은 TypeError)로 보인다.
    const abort = new AbortController();
    const deadline = setTimeout(() => abort.abort(), opts.timeoutMs ?? REQUEST_TIMEOUT_MS);
    try {
      return await exchange<T>(method, path, headers, body, abort.signal);
    } finally {
      clearTimeout(deadline);
    }
  }

  async function exchange<T>(method: string, path: string, headers: Headers, body: unknown, signal: AbortSignal): Promise<T> {
    const res = await doFetch(baseUrl + path, {
      method,
      headers,
      redirect: 'manual',
      credentials: 'same-origin',
      signal,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (res.type === 'opaqueredirect' || res.redirected || (res.status >= 300 && res.status < 400)) throw new AuthExpiredError();
    if (res.status === 204) return undefined as T;
    if (!isJson(res)) {
      // 우리 서버는 항상 JSON으로 답한다. JSON이 아닌 2xx·401·403은 로그인 페이지로 본다(프록시의 502 등은 ApiError).
      if (res.ok || res.status === 401 || res.status === 403) throw new AuthExpiredError();
      throw new ApiError(res.status, null);
    }
    const parsed: unknown = JSON.parse((await res.text()) || 'null');
    if (!res.ok) throw new ApiError(res.status, parsed);
    return parsed as T;
  }

  const enc = encodeURIComponent;
  return {
    health: () => request('GET', '/api/health'),
    content: () => request('GET', '/api/content'),
    pinStatus: () => request('GET', '/api/pin/status'),
    pinSetup: (pin) => request('POST', '/api/pin/setup', { pin }),
    pinVerify: (pin) => request('POST', '/api/pin/verify', { pin }),
    profiles: () => request('GET', '/api/profiles'),
    createProfile: (token, body) => request('POST', '/api/profiles', body, token),
    updateProfile: (token, id, patch) => request('PUT', `/api/profiles/${enc(id)}`, patch, token),
    updateSettings: (token, id, patch) => request('PUT', `/api/profiles/${enc(id)}/settings`, patch, token),
    voices: () => request('GET', '/api/voices'),
    voiceIndex: (id) => request('GET', `/api/voices/${enc(id)}/index`),
    updateVoice: (id, voice) => request('PUT', `/api/profiles/${enc(id)}/voice`, { voice }),
    progress: (id) => request('GET', `/api/profiles/${enc(id)}/progress`),
    achievements: (id) => request('GET', `/api/profiles/${enc(id)}/achievements`),
    postEvents: (id, events) => request('POST', `/api/profiles/${enc(id)}/events`, events),
    confirm: (token, id, stepId) => request('POST', `/api/profiles/${enc(id)}/steps/${enc(stepId)}/confirm`, undefined, token),
    summary: (token) => request('GET', '/api/parent/summary', undefined, token),
    perf: (body) => request('POST', '/api/perf', body),
  };
}
