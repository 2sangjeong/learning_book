import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const SCRIPT = resolve('scripts/content-check.ts');
const TSX = resolve('node_modules/.bin/tsx');
const SLICE = resolve('content/math.slice.json');
const BAD = resolve('tests/content/fixtures/bad-range.json');

// 부모 vitest의 환경(VITEST*, 커버리지 경로)이 안쪽 vitest 실행에 새지 않게 한다.
const cleanEnv = (): NodeJS.ProcessEnv => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('VITEST') || k === 'NODE_V8_COVERAGE') delete env[k];
  return env;
};

const run = (args: string[]) => spawnSync(TSX, [SCRIPT, ...args], { encoding: 'utf8', env: cleanEnv() });

describe('content:check', () => {
  test('깨진 내용이면 exit 1이고 quick 내용을 만들지 않는다', () => {
    const out = join(mkdtempSync(join(tmpdir(), 'content-check-')), 'quick.json');
    const r = run([BAD, '--out', out]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('스키마·의미 검사 실패');
    expect(existsSync(out)).toBe(false);
  });

  test('없는 파일도 exit 1', () => {
    const r = run(['/no/such/content.json']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('내용 파일을 읽을 수 없음');
  });

  test('정상 내용이면 검증·K5·quick 재생성을 모두 거쳐 exit 0', () => {
    const out = join(mkdtempSync(join(tmpdir(), 'content-check-')), 'quick.json');
    const r = run([SLICE, '--out', out]);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('스키마·의미 검사 통과');
    expect(r.stdout).toContain('K5 통과');
    const quick = JSON.parse(readFileSync(out, 'utf8')) as { books: { steps: { mastery: { requiredCleanSolves: number } }[] }[] };
    const solves = quick.books.flatMap((b) => b.steps.map((s) => s.mastery.requiredCleanSolves));
    expect(solves.length).toBeGreaterThan(0);
    expect(solves.every((n) => n === 1)).toBe(true);
  }, 180_000);
});
