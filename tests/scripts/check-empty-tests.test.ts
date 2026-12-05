import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const SCRIPT = resolve('scripts/check-empty-tests.mjs');

const run = (body: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'empty-tests-'));
  mkdirSync(join(dir, 'tests'));
  writeFileSync(join(dir, 'tests', 'a.test.ts'), body);
  return spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: 'utf8' });
};

describe('check-empty-tests', () => {
  // 이 파일 자체가 검사에 걸리지 않도록 호출부와 본문을 따로 적어 조립한다.
  const mk = (call: string, name: string, body: string) => `${call}(${name}, ${body});`;
  test.each([
    ['test', "'x'", '() => {}'],
    ['it', "'x'", 'async () => { }'],
    ['test', "'x'", 'function () {\n}'],
    ['test', "'x'", '() => { /* 아직 */ }'],
    ['test', "'x'", '() => {\n  // todo\n}'],
    ['test', '`x`', '() => {}'],
    ['test.skip', "'x'", '() => {}'],
  ])('빈 본문은 exit 1: %s %s %s', (call, name, body) => {
    const r = run(mk(call, name, body));
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('a.test.ts:1');
  });

  test('본문이 있으면 exit 0', () => {
    expect(run(mk('test', "'x'", '() => { expect(1).toBe(1); }')).status).toBe(0);
  });

  test('tests 디렉터리가 없으면 exit 0', () => {
    const dir = mkdtempSync(join(tmpdir(), 'empty-tests-none-'));
    expect(spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: 'utf8' }).status).toBe(0);
  });
});
