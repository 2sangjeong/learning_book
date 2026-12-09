import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

/**
 * deploy.sh를 임시 git 저장소 안에서 돌린다(가짜 pack.sh, 가짜 ssh, 가짜 sleep). 미니 PC에 닿지 않는다.
 * 가짜 ssh의 health 응답은 health.seq(읽을 때마다 하나씩) → health 파일 순서다.
 */
function setup(state: Record<string, string>, opts: { releaseExists?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-sh-'));
  const repo = join(dir, 'repo');
  mkdirSync(join(repo, 'deploy'), { recursive: true });
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'state'));
  for (const f of ['deploy.sh', 'lib.sh', 'compose.yaml']) copyFileSync(resolve('deploy', f), join(repo, 'deploy', f));
  writeFileSync(
    join(repo, 'deploy/pack.sh'),
    '#!/usr/bin/env bash\necho ran >> "$FAKE_DIR/pack.log"\nf="$FAKE_DIR/mathbook-fake.tar.gz"\necho tarball > "$f"\necho "$f"\n',
  );
  chmodSync(join(repo, 'deploy/pack.sh'), 0o755);
  const git = (...a: string[]) => spawnSync('git', ['-c', 'user.email=t@t.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...a], { cwd: repo, encoding: 'utf8' });
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'init');
  const sha = git('rev-parse', '--short=7', 'HEAD').stdout.trim();

  copyFileSync(resolve('tests/fixtures/fake-ssh.sh'), join(dir, 'bin/ssh'));
  writeFileSync(join(dir, 'bin/sleep'), '#!/usr/bin/env bash\nexit 0\n');
  for (const b of ['ssh', 'sleep']) chmodSync(join(dir, 'bin', b), 0o755);
  for (const [k, v] of Object.entries(state)) writeFileSync(join(dir, 'state', k), v.replaceAll('SHA', sha) + '\n');
  writeFileSync(join(dir, 'health'), 'unhealthy');
  writeFileSync(join(dir, 'env.site'), 'HOME_SERVER_HOST=fake-host-abc\nSTAGING_PORT=45679\n');
  // 릴리스 폴더가 이미 있으면 test -d가 성공(기본), 없으면 업로드한다
  if (opts.releaseExists === false) writeFileSync(join(dir, 'absent'), `releases/${sha}\n`);
  const log = join(dir, 'deploy-log.md');
  const run = (args: string[] = []) =>
    spawnSync('bash', [join(repo, 'deploy/deploy.sh'), ...args], {
      cwd: repo,
      encoding: 'utf8',
      input: '',
      env: {
        ...process.env,
        PATH: `${join(dir, 'bin')}:${process.env['PATH']}`,
        FAKE_DIR: dir,
        ENV_SITE: join(dir, 'env.site'),
        DEPLOY_LOG: log,
        HEALTH_TIMEOUT: '2',
      },
    });
  const read = (f: string) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '');
  const health = (v: string) => writeFileSync(join(dir, 'health'), v);
  const seq = (...v: string[]) => writeFileSync(join(dir, 'health.seq'), v.join('\n') + '\n');
  return { dir, sha, run, read, health, seq, log: () => (existsSync(log) ? readFileSync(log, 'utf8') : '') };
}

const curls = (calls: string) => calls.split('\n').filter((l) => l.includes('curl -s')).length;

describe('deploy.sh 같은 sha 재시작(D1)', () => {
  test('재시작 뒤 health가 정상이면 exit 1(이번 배포는 실패), health를 한 번 더 확인했다', () => {
    const t = setup({ 'staging.cur': 'SHA' });
    t.seq('unhealthy', t.sha);
    const r = t.run();
    expect(r.status).toBe(1);
    expect(curls(t.read('calls.log'))).toBe(2); // 처음 실패 확인 + 재시작 뒤 확인
    expect(t.log()).toContain('실패(같은 sha 재기동 정상)');
    expect(t.read('state/staging.cur')).toBe(t.sha + '\n');
  });

  test('재시작 뒤에도 health가 실패하면 exit 3으로 알린다(조용히 넘어가지 않는다)', () => {
    const t = setup({ 'staging.cur': 'SHA' });
    const r = t.run();
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('재기동');
    expect(t.log()).toContain('실패(같은 sha 재기동 실패)');
    expect(t.read('calls.log')).not.toMatch(/rm -rf "[0-9a-f]{7}"/); // cur 릴리스는 지우지 않는다
  });
});

describe('deploy.sh 실패한 릴리스 폴더 정리(D5)', () => {
  const removal = (sha: string) => new RegExp(`rm -rf "${sha}"`);

  test('실패해서 이전 버전으로 복귀하면 이번에 올린 폴더를 지운다', () => {
    const t = setup({ 'staging.cur': 'old0001' }, { releaseExists: false });
    t.health('old0001');
    const r = t.run();
    expect(r.status).toBe(1);
    expect(t.log()).toContain('실패→복귀');
    expect(t.read('calls.log')).toMatch(removal(t.sha));
    expect(t.read('state/staging.cur')).toBe('old0001\n');
  });

  test('되돌릴 이전이 없어 컨테이너를 내린 경우에도 지운다', () => {
    const t = setup({}, { releaseExists: false });
    const r = t.run();
    expect(r.status).toBe(1);
    expect(t.log()).toContain('실패(이전 없음)');
    expect(t.read('calls.log')).toMatch(removal(t.sha));
  });

  test('지우는 명령은 cur/prev 상태 파일이 가리키는 릴리스를 건너뛰는 검사를 포함한다', () => {
    const t = setup({ 'staging.cur': 'old0001' }, { releaseExists: false });
    t.health('old0001');
    t.run();
    const cmd = t.read('calls.log').split('\n').find((l) => removal(t.sha).test(l)) ?? '';
    expect(cmd).toContain('state/*.cur');
    expect(cmd).toContain('state/*.prev');
    expect(cmd).toContain('grep -qx');
  });

  test('복귀도 실패하면(exit 3) 폴더를 지우지 않는다: 아직 그 폴더로 돌고 있을 수 있다', () => {
    const t = setup({ 'staging.cur': 'old0001' }, { releaseExists: false });
    const r = t.run();
    expect(r.status).toBe(3);
    expect(t.read('calls.log')).not.toMatch(removal(t.sha));
  });

  test('이번에 올린 폴더가 아니면(이미 있던 릴리스) 실패해도 지우지 않는다', () => {
    const t = setup({ 'staging.cur': 'old0001' }, { releaseExists: true });
    t.health('old0001');
    const r = t.run();
    expect(r.status).toBe(1);
    expect(t.read('calls.log')).not.toMatch(removal(t.sha));
  });

  test('성공하면 지우지 않고 cur를 새 sha로 바꾼다', () => {
    const ok = setup({ 'staging.cur': 'old0001' }, { releaseExists: false });
    ok.health(ok.sha);
    const r = ok.run();
    expect(r.status).toBe(0);
    expect(ok.read('state/staging.cur')).toBe(ok.sha + '\n');
    expect(ok.read('state/staging.prev')).toBe('old0001\n');
    expect(ok.read('calls.log')).not.toMatch(removal(ok.sha));
  });
});

describe('deploy.sh --dry-run', () => {
  test('pack과 원격 변경 없이 명령만 출력하고, 호스트·포트 값은 가린다', () => {
    const t = setup({ 'staging.cur': 'old0001' }, { releaseExists: false });
    const r = t.run(['--dry-run']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('[dry-run]');
    expect(r.stdout).toContain('mathbook-staging');
    expect(r.stdout).toContain('tar -xzf');
    expect(r.stdout).toContain('아무것도 실행하지 않았습니다');
    expect(r.stdout).not.toContain('fake-host-abc');
    expect(r.stdout).not.toContain('45679');
    expect(t.read('pack.log')).toBe('');
    expect(t.read('state/staging.cur')).toBe('old0001\n');
    expect(t.log()).toBe('');
    expect(t.read('calls.log')).not.toContain('docker compose');
    expect(t.read('stdin.log')).not.toContain('docker compose'); // 가짜 ssh로 가는 stdin도 없다
  });

  test('모르는 옵션은 여전히 거절한다', () => {
    expect(setup({}).run(['--nope']).status).toBe(1);
  });
});