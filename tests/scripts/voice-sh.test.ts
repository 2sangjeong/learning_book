import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const VOICE = resolve('deploy/voice.sh');

/** 가짜 ssh·rsync·npm으로 미니 PC에 닿지 않고 돌린다. voices 파일은 /api/voices 응답이다. */
function setup(state: Record<string, string>, opts: { health?: string; voices?: string; npmExit?: number } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'voice-sh-'));
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'state'));
  copyFileSync(resolve('tests/fixtures/fake-ssh.sh'), join(dir, 'bin/ssh'));
  const logger = (name: string) => `#!/usr/bin/env bash\necho "$*" >> "$FAKE_DIR/${name}.log"\nexit "${'$'}{FAKE_${name.toUpperCase()}_EXIT:-0}"\n`;
  // rsync: 인자를 남긴다. 가져오기(원본이 host:경로)면 도착 폴더를 만들어 둔다(내려받은 팩 검사용).
  writeFileSync(join(dir, 'bin/rsync'), logger('rsync').replace('exit "', 'last="${@: -1}"; [[ "$last" == *:* ]] || mkdir -p "$last"\nexit "'));
  writeFileSync(join(dir, 'bin/npm'), logger('npm'));
  for (const b of ['ssh', 'rsync', 'npm']) chmodSync(join(dir, 'bin', b), 0o755);
  for (const [k, v] of Object.entries(state)) writeFileSync(join(dir, 'state', k), v + '\n');
  writeFileSync(join(dir, 'health'), opts.health ?? 'abc1234');
  if (opts.voices !== undefined) writeFileSync(join(dir, 'voices'), opts.voices);
  writeFileSync(join(dir, 'env.site'), 'HOME_SERVER_HOST=fake-host-abc\nSTAGING_PORT=45679\nAPP_PORT=45680\n');
  const pack = join(dir, 'packs', 'dad');
  mkdirSync(pack, { recursive: true });
  const log = join(dir, 'deploy-log.md');
  const run = (args: string[]) =>
    spawnSync('bash', [VOICE, ...args], {
      encoding: 'utf8',
      input: '',
      env: {
        ...process.env,
        PATH: `${join(dir, 'bin')}:${process.env['PATH']}`,
        FAKE_DIR: dir,
        FAKE_NPM_EXIT: String(opts.npmExit ?? 0),
        ENV_SITE: join(dir, 'env.site'),
        DEPLOY_LOG: log,
        HEALTH_TIMEOUT: '2',
        VOICES_TRIES: '1',
      },
    });
  const read = (f: string) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '');
  return { dir, pack, run, read, log: () => (existsSync(log) ? readFileSync(log, 'utf8') : '') };
}

const STATE = { 'staging.cur': 'abc1234', 'prod.cur': 'abc1234' };
const VOICES = '[{"id":"dad","label":"x","clipCount":3}]';

describe('voice.sh 인자 검사', () => {
  test('인자 없음·모르는 명령·빠진 인자는 exit 2이고 원격을 건드리지 않는다', () => {
    const t = setup(STATE);
    expect(t.run([]).status).toBe(2);
    expect(t.run(['bogus']).status).toBe(2);
    expect(t.run(['push']).status).toBe(2);
    expect(t.run(['push', t.pack, '--bogus']).status).toBe(2);
    expect(t.run(['push', t.pack, 'extra']).status).toBe(2);
    expect(t.run(['promote']).status).toBe(2);
    expect(t.run(['promote', 'dad', '--approved-by']).status).toBe(2);
    expect(t.run(['promote', 'BAD ID', '--approved-by', '아빠']).status).toBe(2);
    expect(t.read('calls.log')).toBe('');
    expect(t.read('rsync.log')).toBe('');
  });

  test('promote에 --approved-by가 없으면 exit 2', () => {
    const t = setup(STATE);
    const r = t.run(['promote', 'dad']);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('--approved-by');
    expect(t.read('calls.log')).toBe('');
  });
});

describe('voice.sh push', () => {
  test('--dry-run은 명령만 출력한다(rsync·재시작·기록 없음, 호스트 값은 가림)', () => {
    const t = setup(STATE);
    const r = t.run(['push', t.pack, '--dry-run']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('[dry-run] rsync');
    expect(r.stdout).toContain('--chmod=D700,F600'); // 홈 서버에는 소유자(uid 1000)만 읽고 쓴다
    expect(r.stdout).toContain('voices-staging/dad/');
    expect(r.stdout).toContain('mathbook-staging');
    expect(r.stdout).toContain('VOICES_DIR=');
    expect(r.stdout).not.toContain('fake-host-abc');
    expect(r.stdout).not.toContain('45679');
    expect(t.read('rsync.log')).toBe('');
    expect(t.read('npm.log')).toContain('voice:check');
    expect(t.read('calls.log')).not.toContain('docker compose');
    expect(t.log()).toBe('');
  });

  test('형식 검사에 실패하면 exit 1, 원격에 아무것도 보내지 않는다', () => {
    const t = setup(STATE, { npmExit: 1 });
    const r = t.run(['push', t.pack]);
    expect(r.status).toBe(1);
    expect(t.read('rsync.log')).toBe('');
    expect(t.read('calls.log')).toBe('');
    expect(t.log()).toBe('');
  });

  test('없는 폴더는 exit 1', () => {
    expect(setup(STATE).run(['push', '/no/such/pack']).status).toBe(1);
  });

  test('올라간 릴리스가 없으면 멈춘다', () => {
    const t = setup({});
    const r = t.run(['push', t.pack]);
    expect(r.status).toBe(1);
    expect(t.read('rsync.log')).toBe('');
  });

  test('실제 실행(가짜 ssh): 올리고 재시작하고 /api/voices에 보이면 기록한다', () => {
    const t = setup(STATE, { voices: VOICES });
    const r = t.run(['push', t.pack]);
    expect(r.status).toBe(0);
    expect(t.read('rsync.log')).toContain('--chmod=D700,F600');
    expect(t.read('rsync.log')).not.toContain('755');
    expect(t.read('rsync.log')).not.toContain('644');
    expect(t.read('rsync.log')).toContain('mathbook/voices-staging/dad/');
    expect(t.read('stdin.log')).toContain('mathbook-staging');
    expect(t.read('stdin.log')).toContain('voices-staging');
    expect(t.log()).toMatch(/\| staging \| voice-push \| abc1234 \| ok\(dad\) \|/);
  });

  test('/api/voices에 id가 안 보이면 exit 1, 실패를 기록한다', () => {
    const t = setup(STATE, { voices: '[]' });
    const r = t.run(['push', t.pack]);
    expect(r.status).toBe(1);
    expect(t.log()).toContain('실패(dad)');
  });
});

describe('voice.sh promote', () => {
  test('--dry-run은 복사·재시작 명령만 출력한다', () => {
    const t = setup(STATE);
    const r = t.run(['promote', 'dad', '--approved-by', '아빠', '--dry-run']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('voices-prod');
    expect(r.stdout).toContain('mathbook-prod');
    expect(r.stdout).not.toContain('fake-host-abc');
    expect(r.stdout).not.toContain('45680');
    expect(t.read('calls.log')).not.toContain('docker compose');
    expect(t.log()).toBe('');
  });

  test('복사 전에 스테이징 팩을 내려받아 형식·이름(sha256) 검사를 한다(D7)', () => {
    const t = setup(STATE, { voices: VOICES });
    const r = t.run(['promote', 'dad', '--approved-by', '아빠']);
    expect(r.status).toBe(0);
    const rsync = t.read('rsync.log');
    expect(rsync).toMatch(/fake-host-abc:mathbook\/voices-staging\/dad\/ \S+\/dad\/$/m); // 원본은 스테이징, 도착은 로컬 임시 폴더
    expect(rsync).not.toContain('--delete');
    const npm = t.read('npm.log');
    expect(npm).toContain('voice:check');
    expect(npm).toContain('--verify-hash');
    expect(npm).toMatch(/--pack \S+\/dad /);
    // 검사를 통과하면 복사 명령이 원격에 간다(실패하면 가지 않는 것은 아래 시험)
    expect(t.read('calls.log')).toContain('cp -a');
  });

  test('형식·이름 검사에 실패하면 복사도 재시작도 기록도 하지 않고 exit 1', () => {
    const t = setup(STATE, { voices: VOICES, npmExit: 1 });
    const r = t.run(['promote', 'dad', '--approved-by', '아빠']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('검사 실패');
    expect(t.read('calls.log')).not.toContain('cp -a');
    expect(t.read('calls.log')).not.toContain('voices-prod');
    expect(t.read('stdin.log')).not.toContain('docker compose');
    expect(t.log()).toBe('');
  });

  test('--dry-run도 형식 검사는 실제로 하고, 실패하면 명령을 출력하지 않는다', () => {
    const t = setup(STATE, { npmExit: 1 });
    const r = t.run(['promote', 'dad', '--approved-by', '아빠', '--dry-run']);
    expect(r.status).toBe(1);
    expect(r.stdout).not.toContain('[dry-run]');
    expect(t.read('npm.log')).toContain('--verify-hash');
  });

  test('운영에 올라간 릴리스가 없으면 스테이징 팩을 내려받거나 해시를 계산하기 전에 멈춘다', () => {
    const t = setup({ 'staging.cur': 'abc1234' }, { voices: VOICES });
    const r = t.run(['promote', 'dad', '--approved-by', '아빠']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('prod');
    expect(t.read('rsync.log')).toBe('');
    expect(t.read('npm.log')).toBe('');
  });

  test('스테이징에 팩이 없으면 내려받기 전에 멈춘다', () => {
    const t = setup(STATE, { voices: VOICES });
    writeFileSync(join(t.dir, 'absent'), 'voices-staging/dad/manifest.json\n');
    const r = t.run(['promote', 'dad', '--approved-by', '아빠']);
    expect(r.status).toBe(1);
    expect(t.read('rsync.log')).toBe('');
  });

  test('실제 실행(가짜 ssh): 복사·재시작·확인 뒤 승인자 라벨과 함께 기록한다', () => {
    const t = setup(STATE, { voices: VOICES });
    const r = t.run(['promote', 'dad', '--approved-by', '아빠']);
    expect(r.status).toBe(0);
    expect(t.read('calls.log')).toContain('voices-prod');
    expect(t.read('stdin.log')).toContain('mathbook-prod');
    expect(t.log()).toMatch(/\| abc1234 \| prod \| voice \| 아빠 \| ok\(dad\) \|/);
  });

  test('운영에 올라간 릴리스가 없거나 확인에 실패하면 exit 1', () => {
    expect(setup({ 'staging.cur': 'abc1234' }, { voices: VOICES }).run(['promote', 'dad', '--approved-by', '아빠']).status).toBe(1);
    const t = setup(STATE, { voices: '[]' });
    expect(t.run(['promote', 'dad', '--approved-by', '아빠']).status).toBe(1);
    expect(t.log()).toContain('실패(dad)');
  });
});
