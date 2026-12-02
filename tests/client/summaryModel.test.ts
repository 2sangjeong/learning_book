import { expect, test } from 'vitest';
import type { SummaryRow } from '../../src/client/api.js';
import { SUMMARY_COLUMNS, summaryRows } from '../../src/client/summaryModel.js';

const row = (over: Partial<SummaryRow> = {}): SummaryRow => ({
  profileId: 'p1', stepId: 'math.b1.s3', attempts: 5, helps: 2, avgMs: 12_000, completedAt: '2026-12-10T10:00:00.000Z',
  confirmations: [{ ts: '2026-12-10T10:00:05.000Z', device: 'android' }], ...over,
});

test('열 제목은 아이·단계·시도 수·같이 세기 횟수·평균 소요 시간(초)·완료일·부모 확인 기록', () => {
  expect(SUMMARY_COLUMNS).toEqual(['아이', '단계', '시도 수', '같이 세기 횟수', '평균 소요 시간(초)', '완료일', '부모 확인 기록']);
});

test('summaryRows: 이름·단계 제목·초(소수 1자리)·완료일·확인 기록(시각·기기)', () => {
  const [r] = summaryRows([row()], new Map([['math.b1.s3', '묶기']]), new Map([['p1', '하늘']]), 'UTC');
  expect(r).toEqual(['하늘', '묶기', '5', '2', '12.0', '2026-12-10', ['2026-12-10 10:00 안드로이드']]);
});

test('summaryRows: 완료일도 기기 시간대의 날짜(UTC 16시는 서울에서 다음 날)', () => {
  const r = (tz: string) => summaryRows([row({ completedAt: '2026-12-10T16:00:00.000Z' })], new Map(), new Map(), tz)[0]![5];
  expect(r('UTC')).toBe('2026-12-10');
  expect(r('Asia/Seoul')).toBe('2026-12-11');
});

test('summaryRows: 값이 없으면 -, 모르는 id는 id 그대로, 확인 기록 여러 개·기기 이름 변환', () => {
  const [r] = summaryRows(
    [row({ avgMs: null, completedAt: null, profileId: 'zz', stepId: 'q', confirmations: [{ ts: '2026-12-10T10:00:00.000Z', device: 'ipad' }, { ts: '2026-12-11T01:30:00.000Z', device: 'other' }] })],
    new Map(), new Map(), 'UTC',
  );
  expect(r).toEqual(['zz', 'q', '5', '2', '-', '-', ['2026-12-10 10:00 iPad', '2026-12-11 01:30 기타']]);
  expect(summaryRows([row({ confirmations: [] })], new Map(), new Map(), 'UTC')[0]![6]).toEqual(['-']);
});
