import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { ContentError } from '../../src/content/errors.js';
import { buildApp } from '../../src/server/app.js';
import { REAL_CONTENT, REPO_ROOT } from '../fixtures/paths.js';

const cfg = (contentFile: string) => ({
  port: 0,
  stage: 'staging' as const,
  version: 'test',
  dataDir: mkdtempSync(join(tmpdir(), 'content-test-')),
  contentFile,
  staticDir: join(tmpdir(), 'no-such-static-dir'),
});

test('GET /api/content는 검증된 문서를 돌려주고, health.contentVersion = version', async () => {
  const app = await buildApp(cfg(REAL_CONTENT));
  const doc = JSON.parse(readFileSync(REAL_CONTENT, 'utf8'));
  const r = await app.inject({ url: '/api/content' });
  expect(r.statusCode).toBe(200);
  expect(r.headers['content-type']).toContain('application/json');
  expect(r.json()).toEqual(doc);
  const h = await app.inject({ url: '/api/health' });
  expect(h.json().contentVersion).toBe(doc.version);
  await app.close();
});

test('잘못된 내용 파일이면 buildApp이 ContentError로 실패한다', async () => {
  await expect(buildApp(cfg(join(REPO_ROOT, 'tests/content/fixtures/bad-range.json')))).rejects.toBeInstanceOf(ContentError);
});

test('서버: 잘못된 CONTENT_FILE이면 main이 exit 1과 오류 경로를 출력한다', () => {
  const r = spawnSync('npx', ['tsx', 'src/server/main.ts'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 60_000,
    env: {
      ...process.env,
      PORT: '18099',
      STAGE: 'staging',
      APP_VERSION: 'test',
      DATA_DIR: mkdtempSync(join(tmpdir(), 'content-exit-')),
      CONTENT_FILE: join(REPO_ROOT, 'tests/content/fixtures/bad-range.json'),
    },
  });
  expect(r.status).toBe(1);
  expect(r.stderr).toContain('books[0].steps[0].generator.a[1]');
});
