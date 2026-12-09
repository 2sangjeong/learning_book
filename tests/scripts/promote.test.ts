import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const PROMOTE = resolve('deploy/promote.sh');
const ROLLBACK = resolve('deploy/rollback.sh');

function setup(state: Record<string, string>, health: string, appPort = '45680', extra: { absent?: string[]; healthProd?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'promote-'));
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'state'));
  copyFileSync(resolve('tests/fixtures/fake-ssh.sh'), join(dir, 'bin/ssh'));
  chmodSync(join(dir, 'bin/ssh'), 0o755);
  writeFileSync(join(dir, 'bin/sleep'), '#!/usr/bin/env bash\nexit 0\n');
  chmodSync(join(dir, 'bin/sleep'), 0o755);
  for (const [k, v] of Object.entries(state)) writeFileSync(join(dir, 'state', k), v + '\n');
  writeFileSync(join(dir, 'health'), health);
  if (extra.healthProd !== undefined) writeFileSync(join(dir, `health.${appPort}`), extra.healthProd); // 운영 포트만 다른 응답
  if (extra.absent !== undefined) writeFileSync(join(dir, 'absent'), extra.absent.join('\n') + '\n');
  writeFileSync(join(dir, 'env.site'), 'HOME_SERVER_HOST=fake-host-abc\nSTAGING_PORT=45679\nAPP_PORT=' + appPort + '\n');
  const log = join(dir, 'deploy-log.md');
  const run = (script: string, args: string[]) =>
    spawnSync('bash', [script, ...args], {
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
  return { dir, run, read, log: () => (existsSync(log) ? readFileSync(log, 'utf8') : '') };
}

describe('promote.sh 인자 검사', () => {
  test('--sha가 없으면 exit 2, 원격을 건드리지 않는다', () => {
    const t = setup({ 'staging.cur': 'abc1234' }, 'abc1234');
    const r = t.run(PROMOTE, ['--approved-by', '아빠']);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('--sha');
    expect(t.read('calls.log')).toBe('');
  });

  test('--approved-by가 없으면 exit 2', () => {
    const t = setup({ 'staging.cur': 'abc1234' }, 'abc1234');
    const r = t.run(PROMOTE, ['--sha', 'abc1234']);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('--approved-by');
    expect(t.read('calls.log')).toBe('');
  });

  test('값 없는 --sha, 모르는 옵션도 exit 2', () => {
    const t = setup({ 'staging.cur': 'abc1234' }, 'abc1234');
    expect(t.run(PROMOTE, ['--sha']).status).toBe(2);
    expect(t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠', '--bogus']).status).toBe(2);
  });

  test('sha가 스테이징의 현재 릴리스와 다르면 exit 3, 운영 상태는 그대로', () => {
    const t = setup({ 'staging.cur': 'abc1234', 'prod.cur': 'old0001' }, 'abc1234');
    const r = t.run(PROMOTE, ['--sha', 'zzz9999', '--approved-by', '아빠']);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('abc1234');
    expect(t.read('state/prod.cur')).toBe('old0001\n');
    expect(t.log()).toBe('');
  });
});

describe('운영 포트가 아직 없을 때', () => {
  test('sha 검사(exit 3)는 APP_PORT 없이도 먼저 거절한다', () => {
    const t = setup({ 'staging.cur': 'abc1234' }, 'abc1234', '');
    expect(t.run(PROMOTE, ['--sha', 'zzz9999', '--approved-by', '아빠']).status).toBe(3);
  });
  test('sha가 맞아도 실제 실행은 APP_PORT가 비면 운영을 건드리지 않고 멈춘다', () => {
    const t = setup({ 'staging.cur': 'abc1234' }, 'abc1234', '');
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('APP_PORT');
    expect(t.read('calls.log')).not.toContain('docker compose');
    expect(t.read('stdin.log')).not.toContain('mathbook-prod');
  });
  test('--dry-run은 APP_PORT가 비어도 자리표시자로 명령을 보여 준다', () => {
    const t = setup({ 'staging.cur': 'abc1234' }, 'abc1234', '');
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠', '--dry-run']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('PORT=<APP_PORT>');
    expect(r.stdout).toContain('아무것도 실행하지 않았습니다');
  });
});

describe('promote.sh --dry-run', () => {
  test('실행할 명령만 출력하고 쓰기는 하지 않는다(상태·로그 그대로)', () => {
    const t = setup({ 'staging.cur': 'abc1234', 'prod.cur': 'old0001' }, 'abc1234');
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠', '--dry-run']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('[dry-run]');
    expect(r.stdout).toContain('mathbook-prod');
    expect(r.stdout).toContain('RELEASE=abc1234');
    expect(r.stdout).toContain('compose.prod.yaml');
    // 운영 compose는 승인된 릴리스 폴더의 것을 복사한다(작업 폴더 파일을 보내지 않는다)
    expect(r.stdout).toContain('releases/abc1234/deploy/compose.yaml');
    expect(t.read('stdin.log')).not.toContain('services:');
    // .env.site 값은 이름으로 가려진다
    expect(r.stdout).not.toContain('fake-host-abc');
    expect(r.stdout).not.toContain('45680');
    expect(t.read('state/prod.cur')).toBe('old0001\n');
    expect(t.log()).toBe('');
    // 가짜 ssh에는 읽기 명령만 갔다
    expect(t.read('calls.log')).not.toContain('docker compose');
  });
});

describe('promote.sh 실제 실행(가짜 ssh)', () => {
  test('health가 새 sha가 되면 운영 상태를 바꾸고 승인자·종류를 deploy-log에 남긴다', () => {
    const t = setup({ 'staging.cur': 'abc1234', 'prod.cur': 'old0001' }, 'abc1234');
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠', '--kind', 'content']);
    expect(r.status).toBe(0);
    expect(t.read('state/prod.cur')).toBe('abc1234\n');
    expect(t.read('state/prod.prev')).toBe('old0001\n');
    expect(t.log()).toMatch(/\| \d{4}-\d\d-\d\d \d\d:\d\d \| abc1234 \| prod \| content \| 아빠 \| ok \|/);
    expect(t.read('stdin.log')).toContain('mathbook-prod');
  });

  test('health가 실패하면 이전 운영 sha로 복귀하고 "실패→복귀"를 남긴다', () => {
    // 스테이징은 abc1234를 돌리고 있고(승인 확인 통과), 운영은 새 sha가 되지 못한다
    const t = setup({ 'staging.cur': 'abc1234', 'prod.cur': 'old0001' }, 'abc1234', '45680', { healthProd: 'old0001' });
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠']);
    expect(r.status).toBe(1);
    expect(t.read('state/prod.cur')).toBe('old0001\n');
    expect(t.log()).toMatch(/\| abc1234 \| prod \| code \| 아빠 \| 실패→복귀 \|/);
  });
});

describe('rollback.sh prod --dry-run', () => {
  test('되돌릴 명령만 출력하고 상태를 바꾸지 않는다', () => {
    const t = setup({ 'prod.cur': 'new0002', 'prod.prev': 'old0001' }, 'new0002');
    const r = t.run(ROLLBACK, ['prod', '--approved-by', '아빠', '--dry-run']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('[dry-run]');
    expect(r.stdout).toContain('RELEASE=old0001');
    expect(r.stdout).toContain('mathbook-prod');
    expect(r.stdout).not.toContain('45680');
    expect(t.read('state/prod.cur')).toBe('new0002\n');
    expect(t.log()).toBe('');
    expect(t.read('calls.log')).not.toContain('docker compose');
  });

  test('운영 상태가 아직 없어도 --dry-run은 자리표시자로 명령을 보여 준다', () => {
    const t = setup({}, 'x');
    const r = t.run(ROLLBACK, ['prod', '--approved-by', '아빠', '--dry-run']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('<PREV_SHA>');
  });

  test('--dry-run 없이 이전 버전이 없으면 그대로 exit 1', () => {
    const t = setup({}, 'x');
    const r = t.run(ROLLBACK, ['prod', '--approved-by', '아빠']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('.prev');
  });
});

describe('rollback.sh prod 승인자 라벨(I4)', () => {
  const state = { 'prod.cur': 'new0002', 'prod.prev': 'old0001' };

  test('--approved-by가 없으면 exit 1, 원격·상태·기록을 건드리지 않는다', () => {
    const t = setup(state, 'new0002');
    const r = t.run(ROLLBACK, ['prod']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('--approved-by');
    expect(t.read('calls.log')).toBe('');
    expect(t.read('state/prod.cur')).toBe('new0002\n');
    expect(t.log()).toBe('');
  });

  test('--dry-run이어도 라벨 없이는 멈춘다', () => {
    const t = setup(state, 'new0002');
    const r = t.run(ROLLBACK, ['prod', '--dry-run']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('--approved-by');
    expect(r.stdout).not.toContain('[dry-run]');
    expect(t.read('calls.log')).toBe('');
  });

  test('값이 빈 --approved-by, 값 없는 --approved-by, 모르는 옵션도 exit 1', () => {
    const t = setup(state, 'new0002');
    expect(t.run(ROLLBACK, ['prod', '--approved-by']).status).toBe(1);
    expect(t.run(ROLLBACK, ['prod', '--approved-by', '']).status).toBe(1);
    expect(t.run(ROLLBACK, ['prod', '--approved-by', '아빠', '--bogus']).status).toBe(1);
    expect(t.read('calls.log')).toBe('');
  });

  test('라벨이 있으면 되돌리고 기록 행(동작 rollback, 승인자 라벨)을 남긴다', () => {
    const t = setup(state, 'old0001');
    const r = t.run(ROLLBACK, ['prod', '--approved-by', '아빠']);
    expect(r.status).toBe(0);
    expect(t.read('state/prod.cur')).toBe('old0001\n');
    expect(t.log()).toMatch(/\| old0001 \| prod \| rollback \| 아빠 \| ok \|/);
    expect(t.log()).toContain('| 날짜 | sha | stage | 종류 | 승인자 | 결과 |');
  });

  test('health 실패 뒤 원래 버전이 다시 정상이면 exit 1, 승인자 라벨과 "실패→복귀"가 남는다', () => {
    const t = setup(state, 'zzz9999');
    writeFileSync(join(t.dir, 'health.seq'), 'zzz9999\nnew0002\n'); // 이전 버전 확인 실패 → 원래 버전 확인 정상
    const r = t.run(ROLLBACK, ['prod', '--approved-by', '아빠']);
    expect(r.status).toBe(1);
    expect(t.read('state/prod.cur')).toBe('new0002\n');
    expect(t.log()).toMatch(/\| old0001 \| prod \| rollback \| 아빠 \| 실패→복귀 \|/);
  });

  test('원래 버전 재시작 뒤에도 health가 실패하면 exit 3, "실패→복귀 실패"가 남는다', () => {
    const t = setup(state, 'zzz9999'); // health 응답이 계속 다른 sha
    const r = t.run(ROLLBACK, ['prod', '--approved-by', '아빠']);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('복귀');
    expect(t.read('state/prod.cur')).toBe('new0002\n');
    expect(t.log()).toMatch(/\| old0001 \| prod \| rollback \| 아빠 \| 실패→복귀 실패 \|/);
  });

  test('staging 되돌리기도 같다: 복귀 정상은 exit 1, 복귀도 실패하면 exit 3(기존 기록 형식)', () => {
    const s = { 'staging.cur': 'new0002', 'staging.prev': 'old0001' };
    const a = setup(s, 'zzz9999');
    writeFileSync(join(a.dir, 'health.seq'), 'zzz9999\nnew0002\n');
    expect(a.run(ROLLBACK, ['staging']).status).toBe(1);
    expect(a.log()).toMatch(/\| staging \| rollback \| old0001 \| 실패→복귀 \|/);
    const b = setup(s, 'zzz9999');
    expect(b.run(ROLLBACK, ['staging']).status).toBe(3);
    expect(b.log()).toMatch(/\| staging \| rollback \| old0001 \| 실패→복귀 실패 \|/);
  });

  test('--dry-run과 함께 쓰면 기록 행을 쓰지 않고 라벨을 보여 준다', () => {
    const t = setup(state, 'new0002');
    const r = t.run(ROLLBACK, ['prod', '--dry-run', '--approved-by', '아빠']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('old0001 prod rollback 아빠 ok');
    expect(t.log()).toBe('');
  });

  test('staging은 라벨 없이 되돌리고 기존 기록 형식을 쓴다', () => {
    const t = setup({ 'staging.cur': 'new0002', 'staging.prev': 'old0001' }, 'old0001');
    const r = t.run(ROLLBACK, ['staging']);
    expect(r.status).toBe(0);
    expect(t.log()).toMatch(/\| staging \| rollback \| old0001 \| ok \|/);
  });
});

describe('promote.sh 스테이징 health 확인(D4)', () => {
  test('상태 파일은 맞아도 스테이징이 그 sha를 돌리고 있지 않으면 exit 4, 운영은 그대로', () => {
    const t = setup({ 'staging.cur': 'abc1234', 'prod.cur': 'old0001' }, 'zzz9999');
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠']);
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('zzz9999');
    expect(t.read('state/prod.cur')).toBe('old0001\n');
    expect(t.log()).toBe('');
    expect(t.read('stdin.log')).not.toContain('docker compose');
    expect(t.read('calls.log')).not.toContain('mathbook-prod');
  });

  test('스테이징이 응답하지 않아도 exit 4(--dry-run도 같다: 읽기 확인은 실제로 한다)', () => {
    const t = setup({ 'staging.cur': 'abc1234' }, '');
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠', '--dry-run']);
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('응답 없음');
    expect(r.stdout).not.toContain('[dry-run]');
  });

  test('sha 불일치(exit 3)는 health 확인보다 먼저다', () => {
    const t = setup({ 'staging.cur': 'abc1234' }, 'zzz9999');
    expect(t.run(PROMOTE, ['--sha', 'qqq0000', '--approved-by', '아빠']).status).toBe(3);
  });
});

describe('rollback.sh 내용 파일 확인(D3)', () => {
  const state = { 'staging.cur': 'new0002', 'staging.prev': 'old0001', 'staging.content': 'quick' };

  test('--content quick로 돌던 대상을 math.quick.json이 없는 릴리스로 되돌리면 시작 전에 멈춘다', () => {
    const t = setup(state, 'new0002', '45680', { absent: ['releases/old0001/content/math.quick.json'] });
    const r = t.run(ROLLBACK, ['staging']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('math.quick.json');
    expect(r.stderr).toContain('old0001');
    expect(t.read('stdin.log')).not.toContain('docker compose');
    expect(t.read('state/staging.cur')).toBe('new0002\n');
    expect(t.log()).toBe('');
  });

  test('--dry-run도 같은 곳에서 멈춘다(읽기 확인은 실제로 한다)', () => {
    const t = setup(state, 'new0002', '45680', { absent: ['releases/old0001/content/math.quick.json'] });
    const r = t.run(ROLLBACK, ['staging', '--dry-run']);
    expect(r.status).toBe(1);
    expect(r.stdout).not.toContain('[dry-run]');
  });

  test('내용 파일이 있으면 되돌린다(quick 파일 이름이 명령에 실린다)', () => {
    const t = setup(state, 'old0001');
    const r = t.run(ROLLBACK, ['staging']);
    expect(r.status).toBe(0);
    expect(t.read('state/staging.cur')).toBe('old0001\n');
    expect(t.read('stdin.log')).toContain('CONTENT_FILE=/app/content/math.quick.json');
  });

  test('full 내용은 math.json을 확인한다', () => {
    const t = setup({ 'staging.cur': 'new0002', 'staging.prev': 'old0001' }, 'old0001', '45680', { absent: ['releases/old0001/content/math.json'] });
    const r = t.run(ROLLBACK, ['staging']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('math.json');
  });
});
describe('rollback.sh 복귀할 cur이 없을 때', () => {
  test('되돌리기 health가 실패하고 복구할 원래 버전도 없으면 exit 3과 경고(조용한 exit 1이 아니다)', () => {
    const t = setup({ 'staging.prev': 'old0001' }, 'zzz9999');
    const r = t.run(ROLLBACK, ['staging']);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('비정상');
    expect(t.log()).toMatch(/\| staging \| rollback \| old0001 \| 실패 \|/);
  });
});

describe('promote.sh 같은 sha 재시작(D1과 같은 모양)', () => {
  const state = { 'staging.cur': 'abc1234', 'prod.cur': 'abc1234' };

  test('재시작 뒤 health가 정상이면 exit 1, health를 한 번 더 확인했고 기록에 남는다', () => {
    const t = setup(state, 'abc1234');
    // 읽기 순서: 스테이징 확인 → 운영 처음 확인(실패) → 재시작 뒤 확인(정상)
    writeFileSync(join(t.dir, 'health.seq'), 'abc1234\nunhealthy\nabc1234\n');
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠']);
    expect(r.status).toBe(1);
    expect(t.read('calls.log').split('\n').filter((l) => l.includes('curl -s')).length).toBe(3);
    expect(t.log()).toMatch(/\| abc1234 \| prod \| code \| 아빠 \| 실패\(같은 sha 재기동 정상\) \|/);
    expect(t.read('state/prod.cur')).toBe('abc1234\n');
  });

  test('재시작 뒤에도 health가 실패하면 exit 5로 알린다(조용히 넘어가지 않는다)', () => {
    const t = setup(state, 'abc1234');
    writeFileSync(join(t.dir, 'health.seq'), 'abc1234\nunhealthy\nunhealthy\n');
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠']);
    expect(r.status).toBe(5);
    expect(r.stderr).toContain('재기동');
    expect(t.log()).toMatch(/\| abc1234 \| prod \| code \| 아빠 \| 실패\(같은 sha 재기동 실패\) \|/);
  });

  test('다른 이전 버전으로 복귀도 실패하면 exit 5("실패→복귀 실패")', () => {
    const t = setup({ 'staging.cur': 'abc1234', 'prod.cur': 'old0001' }, 'abc1234');
    writeFileSync(join(t.dir, 'health.seq'), 'abc1234\nunhealthy\nunhealthy\n');
    const r = t.run(PROMOTE, ['--sha', 'abc1234', '--approved-by', '아빠']);
    expect(r.status).toBe(5);
    expect(t.log()).toMatch(/\| abc1234 \| prod \| code \| 아빠 \| 실패→복귀 실패 \|/);
  });
});