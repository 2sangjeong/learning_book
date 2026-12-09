// 클라이언트가 보내고 서버가 기록하는 이벤트(L8). 설계 §6.6의 종류에 problem_start·problem_skip을 더했다.
export const EVENT_TYPES = [
  'step_start',
  'problem_start',
  'problem_skip',
  'drag_drop',
  'answer',
  'help_count_together',
  'step_complete',
  'book_complete',
  'session_end',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export const DEVICES = ['ipad', 'android', 'other'] as const;
export type Device = (typeof DEVICES)[number];

export interface BaseEvent {
  eventId: string;
  ts: string;
  device: Device;
  stepId: string;
  type: EventType;
  [payload: string]: unknown;
}
export interface AnswerEvent extends BaseEvent {
  type: 'answer';
  value: unknown;
  correct: boolean;
  helpShown: boolean;
  problemKey: string;
  msSinceProblemStart: number;
}
export type Event = BaseEvent | AnswerEvent;

const isObject = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);

/** 형식이 맞으면 그대로 돌려주고, 아니면 null. 서버는 null을 rejected로 센다. */
export function validateEvent(x: unknown): Event | null {
  if (!isObject(x)) return null;
  const { eventId, ts, device, stepId, type } = x;
  if (typeof eventId !== 'string' || eventId === '' || eventId.length > 64) return null;
  if (typeof ts !== 'string' || Number.isNaN(Date.parse(ts))) return null;
  if (typeof device !== 'string' || !(DEVICES as readonly string[]).includes(device)) return null;
  if (typeof stepId !== 'string') return null;
  if (typeof type !== 'string' || !(EVENT_TYPES as readonly string[]).includes(type)) return null;
  // 복습·미리 하기 표시. 있으면 'review' 또는 'peek'만 받는다(서버는 이 이벤트를 진도·부모 요약에 세지 않는다).
  if ('mode' in x && x['mode'] !== 'review' && x['mode'] !== 'peek') return null;
  if (type === 'answer') {
    const ms = x['msSinceProblemStart'];
    if (!('value' in x) || x['value'] === undefined) return null;
    if (typeof x['correct'] !== 'boolean' || typeof x['helpShown'] !== 'boolean') return null;
    if (typeof x['problemKey'] !== 'string') return null;
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null;
  }
  return x as Event;
}
