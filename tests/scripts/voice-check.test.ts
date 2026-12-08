import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { loadContentFile } from '../../src/content/loader.js';
import { buildManifest } from '../../src/logic/voice.js';
import { makeVoicePack } from '../fixtures/voicePack.js';

const SCRIPT = resolve('scripts/voice-check.ts');
const TSX = resolve('node_modules/.bin/tsx');
const SLICE = resolve('content/math.slice.json');

// 부모 vitest의 환경(VITEST*, 커버리지 경로)이 안쪽 실행에 새지 않게 한다.
const cleanEnv = (): NodeJS.ProcessEnv => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('VITEST') || k === 'NODE_V8_COVERAGE') delete env[k];
  return env;
};
const run = (args: string[]) => spawnSync(TSX, [SCRIPT, ...args], { encoding: 'utf8', env: cleanEnv() });

let keys: string[] = [];
beforeAll(() => {
  keys = buildManifest(loadContentFile(SLICE)).entries.map((e) => e.key);
});

describe('voice:check', () => {
  test('형식 오류 exit 1', () => {
    const root = mkdtempSync(join(tmpdir(), 'vcheck-'));
    const bad = makeVoicePack(root, 'bad', keys.slice(0, 2), { label: '' });
    const r = run(['--pack', bad.dir, '--content', SLICE]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('label');
    expect(run(['--pack', join(root, 'none'), '--content', SLICE]).status).toBe(1);
  });

  test('빠진 키 개수·키 출력, --strict면 빠진 키가 있을 때 exit 1', () => {
    const root = mkdtempSync(join(tmpdir(), 'vcheck-'));
    expect(keys.length).toBeGreaterThan(5);
    const part = makeVoicePack(root, 'part', keys.slice(0, 3));
    const loose = run(['--pack', part.dir, '--content', SLICE]);
    expect(loose.status).toBe(0);
    expect(loose.stdout).toContain(`빠진 키 ${keys.length - 3}개`);
    expect(loose.stdout).toContain('빠짐: ' + keys[5]);
    expect(loose.stdout).not.toContain('빠짐: ' + keys[0]);
    expect(run(['--pack', part.dir, '--content', SLICE, '--strict']).status).toBe(1);
    const full = makeVoicePack(root, 'full', keys);
    const ok = run(['--pack', full.dir, '--content', SLICE, '--strict']);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('빠진 키 0개');
  });

  test('--verify-hash: 이름이 내용의 sha256과 다르면 exit 1, 맞으면 통과', () => {
    const root = mkdtempSync(join(tmpdir(), 'vcheck-'));
    const pack = makeVoicePack(root, 'hashed', keys.slice(0, 2));
    expect(run(['--pack', pack.dir, '--content', SLICE, '--verify-hash']).status).toBe(0);
    writeFileSync(join(pack.dir, pack.clips[keys[0] as string] as string), 'tampered-bytes');
    expect(run(['--pack', pack.dir, '--content', SLICE]).status).toBe(0); // 옵션이 없으면 검사하지 않는다
    const r = run(['--pack', pack.dir, '--content', SLICE, '--verify-hash']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('sha256');
  });

  test('인자 오류는 exit 2', () => {
    expect(run([]).status).toBe(2);
    expect(run(['--pack']).status).toBe(2);
    expect(run(['--pack', '/x', '--bogus']).status).toBe(2);
  });
});
