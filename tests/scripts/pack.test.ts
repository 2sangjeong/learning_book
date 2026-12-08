import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

/** pack.sh를 임시 git 저장소에서 가짜 node·npm·npx로 돌린다(무거운 설치·빌드 없음). */
function setup(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'pack-sh-'));
  const repo = join(dir, 'repo');
  const bin = join(dir, 'bin');
  mkdirSync(join(repo, 'deploy'), { recursive: true });
  mkdirSync(bin);
  copyFileSync(resolve('deploy/pack.sh'), join(repo, 'deploy/pack.sh'));
  writeFileSync(join(repo, 'deploy/compose.yaml'), 'services: {}\n');
  writeFileSync(join(repo, 'package.json'), '{}\n');
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(repo, name, '..'), { recursive: true });
    writeFileSync(join(repo, name), body);
  }
  const git = (...a: string[]) => spawnSync('git', ['-c', 'user.email=t@t.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...a], { cwd: repo, encoding: 'utf8' });
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'init');

  const stub = (name: string, body: string) => {
    writeFileSync(join(bin, name), '#!/usr/bin/env bash\n' + body);
    chmodSync(join(bin, name), 0o755);
  };
  stub('node', 'echo v24.0.0\n');
  stub('npm', 'echo "npm $*" >> "$FAKE_DIR/calls.log"\ncase "$1" in ci) mkdir -p node_modules ;; run) [ "$2" = build ] && mkdir -p dist ;; esac\nexit 0\n');
  stub('npx', 'echo "npx $*" >> "$FAKE_DIR/calls.log"\n[[ "$*" == *make-quick-content* ]] && echo quick > content/math.quick.json\nexit 0\n');
  const out = join(dir, 'out');
  const run = () =>
    spawnSync('bash', [join(repo, 'deploy/pack.sh')], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env['PATH']}`, FAKE_DIR: dir, PACK_OUT_DIR: out },
    });
  const calls = () => (existsSync(join(dir, 'calls.log')) ? readFileSync(join(dir, 'calls.log'), 'utf8') : '');
  return { run, calls, out };
}

describe('pack.sh quick 내용(D2)', () => {
  test('content/math.json이 없으면 말없이 건너뛰지 않고 실패로 멈춘다(묶음도 만들지 않는다)', () => {
    const t = setup({ 'content/math.slice.json': '{}' });
    const r = t.run();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('content/math.json');
    expect(t.calls()).not.toContain('make-quick-content');
    expect(existsSync(t.out) ? readdirSync(t.out) : []).toEqual([]);
  });

  test('content/math.json이 있으면 quick 내용을 만들어 묶음에 넣는다', () => {
    const t = setup({ 'content/math.json': '{}' });
    const r = t.run();
    expect(r.status).toBe(0);
    expect(t.calls()).toContain('make-quick-content.ts content/math.json content/math.quick.json');
    const tarball = r.stdout.trim().split('\n').at(-1) as string;
    const listing = spawnSync('tar', ['-tzf', tarball], { encoding: 'utf8' }).stdout;
    expect(listing).toContain('content/math.quick.json');
    expect(listing).toContain('deploy/compose.yaml');
  });
});
