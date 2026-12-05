import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const LIB = resolve('deploy/lib.sh');
const envFile = join(mkdtempSync(join(tmpdir(), 'lib-state-')), 'env.site');
writeFileSync(envFile, 'HOME_SERVER_HOST=fake-host-abc\nSTAGING_PORT=45679\n');

// lib.sh를 읽은 뒤 remote()를 가짜로 바꿔 read_state를 실행한다.
const run = (fakeRemote: string) =>
  spawnSync('bash', ['-c', `source "${LIB}"; remote() { ${fakeRemote}; }; v="$(read_state staging cur)"; echo "got=[$v]"`], {
    encoding: 'utf8',
    env: { ...process.env, ENV_SITE: envFile },
  });

describe('read_state', () => {
  test('상태 파일이 없으면(원격이 아무것도 안 내고 성공) 빈 값으로 통과한다', () => {
    const r = run('return 0');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('got=[]');
  });

  test('원격이 sha를 내면 그대로 돌려준다', () => {
    const r = run('echo abc1234');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('got=[abc1234]');
  });

  test('ssh 실패(255)면 메시지를 내고 0이 아닌 코드로 중단한다', () => {
    const r = run('return 255');
    expect(r.status).not.toBe(0);
    expect(r.stdout).not.toContain('got=');
    expect(r.stderr).toContain('원격 상태 읽기 실패');
  });
});
