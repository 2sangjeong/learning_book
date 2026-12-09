import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const LIB = resolve('deploy/lib.sh');
const dir = mkdtempSync(join(tmpdir(), 'deploy-log-'));
const envFile = join(dir, 'env.site');
writeFileSync(envFile, 'HOME_SERVER_HOST=fake-host-abc\nSTAGING_PORT=45679\n');

const STAGING_H = '## 스테이징 기록';
const PROD_H = '## 운영 승인자 기록';
const STAGING_COLS = '| 시각 | 대상 | 동작 | sha | 결과 |';
const PROD_COLS = '| 날짜 | sha | stage | 종류 | 승인자 | 결과 |';

let n = 0;
/** 기록 파일(없으면 만들지 않음)에 bash 함수를 실행하고 파일 내용을 돌려준다. */
function run(initial: string | null, calls: string): string {
  const log = join(dir, `log-${n++}.md`);
  if (initial !== null) writeFileSync(log, initial);
  const r = spawnSync('bash', ['-c', `source "${LIB}"; ${calls}`], { encoding: 'utf8', env: { ...process.env, ENV_SITE: envFile, DEPLOY_LOG: log } });
  expect(r.status, r.stderr).toBe(0);
  return existsSync(log) ? readFileSync(log, 'utf8') : '';
}

const twoTables = [
  '# 배포 기록', '', STAGING_H, '', STAGING_COLS, '|---|---|---|---|---|',
  '| 2026-01-01 10:00 | staging | deploy | aaa1111 | ok |', '', PROD_H, '', PROD_COLS, '|---|---|---|---|---|---|',
  '| 2026-01-01 11:00 | aaa1111 | prod | code | 아빠 | ok |', '',
].join('\n');

/** 제목 아래 표의 행(헤더·구분선 제외)만 */
const rows = (text: string, heading: string) => {
  const lines = text.split('\n');
  const i = lines.indexOf(heading);
  const out: string[] = [];
  for (let k = i + 1; k < lines.length && !lines[k]!.startsWith('## '); k++) if (lines[k]!.startsWith('|')) out.push(lines[k]!);
  return out.slice(2);
};

describe('deploy-log 표 분리', () => {
  test('스테이징 행은 스테이징 표의 끝에, 운영 행은 승인자 표의 끝에 붙는다', () => {
    const t = run(twoTables, 'log_row staging deploy bbb2222 "ok(full)"; log_promote_row bbb2222 prod code 아빠 ok; log_row staging voice-push bbb2222 "ok(papa)"');
    const s = rows(t, STAGING_H);
    const p = rows(t, PROD_H);
    expect(s).toHaveLength(3);
    expect(s[0]).toContain('aaa1111');
    expect(s[1]).toMatch(/\| staging \| deploy \| bbb2222 \| ok\(full\) \|$/);
    expect(s[2]).toMatch(/\| staging \| voice-push \| bbb2222 \| ok\(papa\) \|$/);
    expect(p).toHaveLength(2);
    expect(p[1]).toMatch(/\| bbb2222 \| prod \| code \| 아빠 \| ok \|$/);
    // 5열 행은 운영 표에, 6열 행은 스테이징 표에 없다
    for (const r of s) expect(r.split('|').length - 2).toBe(5);
    for (const r of p) expect(r.split('|').length - 2).toBe(6);
  });

  test('기존 행은 바뀌지 않는다', () => {
    const t = run(twoTables, 'log_row staging deploy bbb2222 ok; log_promote_row bbb2222 prod code 아빠 ok');
    for (const line of twoTables.split('\n')) expect(t.split('\n')).toContain(line);
  });

  test('파일이 없으면 두 제목과 표를 만들어 맞는 표에 쓴다(승인자 열 유지)', () => {
    const a = run(null, 'log_row staging deploy bbb2222 ok');
    expect(a).toContain(STAGING_H);
    expect(a).toContain(STAGING_COLS);
    expect(rows(a, STAGING_H)).toHaveLength(1);
    const b = run(null, 'log_promote_row bbb2222 prod code 아빠 ok');
    expect(b).toContain(PROD_H);
    expect(b).toContain(PROD_COLS);
    expect(rows(b, PROD_H)).toHaveLength(1);
    expect(rows(b, PROD_H)[0]).toContain('아빠');
  });

  test('한 표만 있는 파일에는 다른 표를 제목과 함께 새로 만든다', () => {
    const t = run(twoTables.split(PROD_H)[0]!, 'log_promote_row bbb2222 prod rollback 아빠 ok');
    expect(rows(t, STAGING_H)).toHaveLength(1);
    expect(rows(t, PROD_H)).toHaveLength(1);
  });

  test('제목만 있고 표가 없으면(뒤에 다른 표가 이어져도) 그 제목 바로 아래에 머리글과 행을 만든다', () => {
    const orphan = ['# 배포 기록', '', STAGING_H, '', PROD_H, '', PROD_COLS, '|---|---|---|---|---|---|', '| 2026-01-01 11:00 | aaa1111 | prod | code | 아빠 | ok |', ''].join('\n');
    const t = run(orphan, 'log_row staging deploy bbb2222 ok');
    expect(rows(t, STAGING_H)).toHaveLength(1);
    expect(rows(t, STAGING_H)[0]).toContain('bbb2222');
    expect(t.indexOf(STAGING_COLS)).toBeGreaterThan(t.indexOf(STAGING_H));
    expect(t.indexOf(STAGING_COLS)).toBeLessThan(t.indexOf(PROD_H));
    expect(rows(t, PROD_H)).toHaveLength(1);
    expect(rows(t, PROD_H)[0]).toContain('아빠');
  });

  test('파일 끝에 제목만 있어도 같다', () => {
    const t = run(['# 배포 기록', '', STAGING_H, ''].join('\n'), 'log_row staging deploy bbb2222 ok');
    expect(rows(t, STAGING_H)).toHaveLength(1);
    expect(t).toContain(STAGING_COLS);
  });

  test('제목 줄 끝의 공백·CR은 무시한다(표를 새로 만들지 않는다)', () => {
    const crlf = twoTables.replace(STAGING_H, STAGING_H + ' \r');
    const t = run(crlf, 'log_row staging deploy bbb2222 ok');
    expect(t.split('\n').filter((x) => x.startsWith('## 스테이징 기록'))).toHaveLength(1);
    expect(rows(t.replace(' \r', ''), STAGING_H)).toHaveLength(2);
  });

  test('실제 docs/records/deploy-log.md는 두 표로 나뉘어 있고 열 수가 맞다', () => {
    const t = readFileSync(resolve('docs/records/deploy-log.md'), 'utf8');
    expect(t).toContain(STAGING_COLS);
    expect(t).toContain(PROD_COLS);
    const s = rows(t, STAGING_H);
    const p = rows(t, PROD_H);
    expect(s.length).toBeGreaterThan(30);
    expect(p.length).toBeGreaterThan(0);
    for (const r of s) expect(r.split('|').length - 2, r).toBe(5);
    for (const r of p) expect(r.split('|').length - 2, r).toBe(6);
  });
});