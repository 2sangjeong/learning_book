import { expect, test } from 'vitest';
import { createEventLog, isDebugOn } from '../../src/client/debug.js';
import type { Event } from '../../src/logic/events.js';

const ev = (i: number): Event => ({ eventId: 'e' + i, ts: '2026-12-10T10:00:00.000Z', device: 'ipad', stepId: 's' + i, type: 'answer' });

test('확인용 화면: 최근 이벤트는 20개만 남고 오래된 것부터 밀려난다', () => {
  const log = createEventLog();
  for (let i = 0; i < 25; i++) log.add(ev(i));
  const l = log.list();
  expect(l).toHaveLength(20);
  expect(l[0]!.stepId).toBe('s5');
  expect(l.at(-1)!.stepId).toBe('s24');
});

test('확인용 화면: 보관함이 버린 묶음은 이벤트 목록에 한 줄로 남는다(내용 없이 개수·응답만)', () => {
  const log = createEventLog();
  log.add(ev(1));
  log.note('outbox_dropped', '3개 응답 404');
  expect(log.list().map((e) => [e.type, e.stepId])).toEqual([['answer', 's1'], ['outbox_dropped', '3개 응답 404']]);
});

test("확인용 화면: localStorage.debug가 '1'일 때만 켜진다", () => {
  const mk = (v: string | null): Pick<Storage, 'getItem'> => ({ getItem: () => v });
  expect(isDebugOn(mk('1'))).toBe(true);
  expect(isDebugOn(mk(null))).toBe(false);
  expect(isDebugOn(mk('0'))).toBe(false);
  expect(isDebugOn(mk('true'))).toBe(false);
});
