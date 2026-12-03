import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

const SCRIPT = resolve('scripts/check-site-values.mjs');
let dir = '';

// 이 파일 자체가 사설 IP 검사에 걸리지 않도록 조각을 이어 붙여 만든다.
const ip = (...parts: string[]): string => parts.join('.');

const runScript = (cwd: string, files: string[], env: Record<string, string> = {}) =>
  spawnSync(process.execPath, [SCRIPT, ...files], { cwd, encoding: 'utf8', env: { ...process.env, PROFILES_SEED_FILE: '', ...env } });

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'site-values-'));
  writeFileSync(
    join(dir, '.env.site'),
    '# 주석 fake-comment-value\nRELAY_HOST=fake-relay-xyz\nEMPTY_KEY=\nSTAGING_PORT=45678\n',
  );
  writeFileSync(join(dir, 'a.md'), '첫 줄\n설정 fake-relay-xyz 이 있다\n');
  writeFileSync(join(dir, 'ip.md'), `서버 ${ip('192', '168', '10', '20')} 입니다\n`);
  writeFileSync(join(dir, 'clean.md'), 'RELAY_HOST 키 이름만 있고 값은 없다. 포트 4567 과 8080 은 다른 숫자.\n');
});

describe('check-site-values', () => {
  test('설정값이 든 파일이 있으면 exit 1이고 값은 출력하지 않는다', () => {
    const r = runScript(dir, ['a.md']);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('a.md:2');
    expect(r.stdout).not.toContain('fake-relay-xyz');
    expect(r.stderr).not.toContain('fake-relay-xyz');
  });

  test('사설 IP 패턴(192.168.x.x)도 잡는다', () => {
    const r = runScript(dir, ['ip.md']);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('ip.md:1');
    expect(r.stdout).not.toContain('192.168');
  });

  test('깨끗하면 exit 0', () => {
    expect(runScript(dir, ['clean.md']).status).toBe(0);
  });

  test('포트 값도 숫자 경계로 잡는다(부분 일치는 통과)', () => {
    writeFileSync(join(dir, 'port.md'), '포트는 45678 이다\n');
    writeFileSync(join(dir, 'longer.md'), '번호 1456789 는 다르다\n');
    expect(runScript(dir, ['port.md']).status).toBe(1);
    expect(runScript(dir, ['longer.md']).status).toBe(0);
  });

  test.each([
    ['10', '1', '2', '3'],
    ['172', '16', '0', '9'],
    ['172', '31', '255', '1'],
    ['100', '64', '0', '1'],
    ['100', '127', '1', '1'],
  ])('사설·CGNAT 대역 %s.%s.%s.%s', (...parts) => {
    writeFileSync(join(dir, 'x.md'), `ip ${ip(...parts)}\n`);
    expect(runScript(dir, ['x.md']).status).toBe(1);
  });

  test.each(['172.32.0.1', '100.128.0.1', '8.8.8.8', '1.2.3'])('공인 주소·버전 %s는 통과', (ip) => {
    writeFileSync(join(dir, 'y.md'), `ip ${ip}\n`);
    expect(runScript(dir, ['y.md']).status).toBe(0);
  });

  test('PROFILES_SEED_FILE의 프로필 이름도 찾는다(값은 가림)', () => {
    writeFileSync(join(dir, 'seed.json'), JSON.stringify([{ id: 'c1', name: 'fakechildname', icon: 'x', defaults: {} }]));
    writeFileSync(join(dir, 'kid.md'), '오늘은 FakeChildName 이 풀었다\n');
    const hit = runScript(dir, ['kid.md'], { PROFILES_SEED_FILE: join(dir, 'seed.json') });
    expect(hit.status).toBe(1);
    expect(hit.stdout).toContain('kid.md:1');
    expect(hit.stdout.toLowerCase()).not.toContain('fakechildname');
    // 환경변수가 없거나 없는 파일을 가리키면 이름 검사는 하지 않는다
    expect(runScript(dir, ['kid.md']).status).toBe(0);
    expect(runScript(dir, ['kid.md'], { PROFILES_SEED_FILE: join(dir, 'missing.json') }).status).toBe(0);
  });

  test('PROFILES_SEED_FILE이 JSON이 아니거나 배열이 아니면 exit 2', () => {
    writeFileSync(join(dir, 'broken.json'), 'not json');
    writeFileSync(join(dir, 'obj.json'), '{"a":1}');
    expect(runScript(dir, ['clean.md'], { PROFILES_SEED_FILE: join(dir, 'broken.json') }).status).toBe(2);
    expect(runScript(dir, ['clean.md'], { PROFILES_SEED_FILE: join(dir, 'obj.json') }).status).toBe(2);
  });

  test('git 추적 .m4a 또는 dist/ 안 .wav → exit 1(이름만 출력), 깨끗한 저장소는 exit 0', () => {
    const repo = mkdtempSync(join(tmpdir(), 'site-values-audio-'));
    const git = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' });
    git('init', '-q');
    writeFileSync(join(repo, '.env.site'), 'STAGING_PORT=45678\n');
    writeFileSync(join(repo, 'note.md'), '깨끗한 문서\n');
    git('add', 'note.md');
    expect(runScript(repo, []).status).toBe(0);
    writeFileSync(join(repo, 'clip.m4a'), 'bytes');
    git('add', 'clip.m4a');
    const tracked = runScript(repo, []);
    expect(tracked.status).toBe(1);
    expect(tracked.stdout).toContain('clip.m4a');
    git('rm', '-q', '--cached', 'clip.m4a');
    expect(runScript(repo, []).status).toBe(0); // 추적하지 않는 파일은 dist 밖이면 본다
    mkdirSync(join(repo, 'dist'));
    writeFileSync(join(repo, 'dist', 'tone.WAV'), 'bytes');
    const inDist = runScript(repo, []);
    expect(inDist.status).toBe(1);
    expect(inDist.stdout).toContain('dist/tone.WAV');
    // 그 밖의 확장자(.webm .mp3 .ogg .opus)도 같다
    rmSync(join(repo, 'dist', 'tone.WAV'));
    for (const ext of ['webm', 'mp3', 'ogg', 'opus']) {
      writeFileSync(join(repo, 'dist', 'a.' + ext), 'bytes');
      expect(runScript(repo, []).status).toBe(1);
      rmSync(join(repo, 'dist', 'a.' + ext));
    }
    expect(runScript(repo, []).status).toBe(0);
  });

  test('.env.site가 없으면 exit 2', () => {
    const empty = mkdtempSync(join(tmpdir(), 'site-values-empty-'));
    writeFileSync(join(empty, 'c.md'), 'x\n');
    expect(runScript(empty, ['c.md']).status).toBe(2);
  });

  test('읽을 수 없는 경로는 exit 2', () => {
    expect(runScript(dir, ['no-such-file.md']).status).toBe(2);
  });
});
