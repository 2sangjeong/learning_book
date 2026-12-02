import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const LIB = resolve('deploy/lib.sh');
const DEPLOY = resolve('deploy/deploy.sh');
const envFile = join(mkdtempSync(join(tmpdir(), 'content-select-')), 'env.site');
writeFileSync(envFile, 'HOME_SERVER_HOST=fake-host-abc\nSTAGING_PORT=45679\n');
const env = { ...process.env, ENV_SITE: envFile };

// lib.sh를 읽고 remote()를 가짜로 바꿔 함수를 시험한다(원격 접속 없음).
const lib = (script: string) => spawnSync('bash', ['-c', `source "${LIB}"; ${script}`], { encoding: 'utf8', env });

describe('content_file', () => {
  test.each([
    ['slice', '/app/content/math.slice.json'],
    ['quick', '/app/content/math.quick.json'],
    ['full', '/app/content/math.json'],
  ])('%s → %s', (name, path) => {
    const r = lib(`content_file ${name}`);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(path);
  });

  test('모르는 값은 메시지를 내고 실패한다', () => {
    const r = lib('content_file bogus');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('slice, quick, full');
  });
});

describe('remote_up 명령에 내용 파일이 실린다', () => {
  test('--content slice로 부르면 compose 실행에 CONTENT_FILE이 들어간다', () => {
    const r = lib('remote() { cat; }; remote_up staging abc1234 slice');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('CONTENT_FILE=/app/content/math.slice.json');
  });
  test('내용을 안 주면 full', () => {
    const r = lib('remote() { cat; }; remote_up staging abc1234');
    expect(r.stdout).toContain('CONTENT_FILE=/app/content/math.json');
  });
  test('모르는 내용이면 원격 명령을 만들기 전에 실패한다', () => {
    const r = lib('remote() { echo REMOTE-CALLED; }; remote_up staging abc1234 bogus');
    expect(r.status).not.toBe(0);
    expect(r.stdout).not.toContain('REMOTE-CALLED');
  });
});

describe('deploy.sh --content', () => {
  test('잘못된 값은 어떤 원격 동작이나 트리 검사보다 먼저 거절한다', () => {
    const r = spawnSync('bash', [DEPLOY, '--content', 'bogus'], { encoding: 'utf8', env });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('slice, quick, full');
    expect(r.stderr).not.toContain('작업 트리');
  });
  test('값이 빠지거나 모르는 옵션이면 거절한다', () => {
    expect(spawnSync('bash', [DEPLOY, '--content'], { encoding: 'utf8', env }).status).toBe(1);
    expect(spawnSync('bash', [DEPLOY, '--nope'], { encoding: 'utf8', env }).status).toBe(1);
  });
});

describe('compose.yaml', () => {
  test('PROFILES_SEED_FILE를 넘기고 비어 있으면 빈 값이다(서버는 빈 값을 쓰지 않는다)', () => {
    const y = readFileSync(resolve('deploy/compose.yaml'), 'utf8');
    expect(y).toMatch(/PROFILES_SEED_FILE: "\$\{PROFILES_SEED_FILE:-\}"/);
  });
  test('pack.sh는 compose.yaml을 릴리스 묶음에 넣는다', () => {
    expect(readFileSync(resolve('deploy/pack.sh'), 'utf8')).toMatch(/parts=\(.*deploy\/compose\.yaml/);
  });
  test('CONTENT_FILE을 컨테이너에 넘기되 비어 있어도(운영 경로) 기본값이 있다', () => {
    const y = readFileSync(resolve('deploy/compose.yaml'), 'utf8');
    expect(y).toMatch(/CONTENT_FILE: "\$\{CONTENT_FILE:-\/app\/content\/math\.json\}"/);
  });
});
