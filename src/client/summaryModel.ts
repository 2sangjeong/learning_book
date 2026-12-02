import type { SummaryRow } from './api.js';

export const SUMMARY_COLUMNS = ['아이', '단계', '시도 수', '같이 세기 횟수', '평균 소요 시간(초)', '완료일', '부모 확인 기록'] as const;

const DEVICE_LABEL: Record<string, string> = { ipad: 'iPad', android: '안드로이드', other: '기타' };

function parts(ts: string, timeZone?: string): Record<string, string> {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ts))
    .reduce<Record<string, string>>((o, p) => ({ ...o, [p.type]: p.value }), {});
}

/** 기기 시간대(또는 timeZone)의 날짜 "YYYY-MM-DD" */
function day(ts: string, timeZone?: string): string {
  const p = parts(ts, timeZone);
  return `${p['year']}-${p['month']}-${p['day']}`;
}

function stamp(ts: string, timeZone?: string): string {
  const p = parts(ts, timeZone);
  return `${day(ts, timeZone)} ${p['hour']}:${p['minute']}`;
}

/** 부모 보기 표의 행. 마지막 칸은 확인 기록마다 한 줄("시각 기기")이고, 없으면 ['-']. timeZone을 비우면 기기 시간대. */
export function summaryRows(
  rows: SummaryRow[],
  stepTitle: Map<string, string>,
  childName: Map<string, string>,
  timeZone?: string,
): Array<[...string[], string[]]> {
  return rows.map((r) => [
    childName.get(r.profileId) ?? r.profileId,
    stepTitle.get(r.stepId) ?? r.stepId,
    String(r.attempts),
    String(r.helps),
    r.avgMs === null ? '-' : (r.avgMs / 1000).toFixed(1),
    r.completedAt === null ? '-' : day(r.completedAt, timeZone),
    r.confirmations.length === 0 ? ['-'] : r.confirmations.map((c) => `${stamp(c.ts, timeZone)} ${DEVICE_LABEL[c.device] ?? c.device}`),
  ]);
}
