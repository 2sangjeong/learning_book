import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import { ConfigError, loadConfig, type ServerConfig } from '../../src/server/config.js';
import { start } from '../../src/server/main.js';
import { REAL_CONTENT } from '../fixtures/paths.js';

const tmpDir = (): string => mkdtempSync(join(tmpdir(), 'mathbook-test-'));
const baseCfg = (extra: Partial<ServerConfig> = {}): ServerConfig => ({
  port: 0,
  stage: 'staging',
  version: 'test',
  dataDir: tmpDir(),
  contentFile: REAL_CONTENT,
  ...extra,
});

test('health는 버전·단계를 돌려주고 CSP를 붙인다', async () => {
  const app = await buildApp(baseCfg());
  const r = await app.inject({ url: '/api/health' });
  expect(r.json()).toEqual({ ok: true, version: 'test', stage: 'staging', contentVersion: '2026-12-11.1' });
  expect(r.headers['content-security-policy']).toContain("default-src 'self'");
  await app.close();
});

test('PORT가 없으면 ConfigError', () => {
  expect(() => loadConfig({ STAGE: 'staging', APP_VERSION: 'x' })).toThrow(ConfigError);
});

test('STAGE가 staging|prod가 아니면 ConfigError', () => {
  expect(() => loadConfig({ PORT: '1', STAGE: 'dev', APP_VERSION: 'x' })).toThrow(ConfigError);
});

describe('loadConfig', () => {
  test('APP_VERSION이 없으면 ConfigError', () => {
    expect(() => loadConfig({ PORT: '1', STAGE: 'prod' })).toThrow(ConfigError);
  });

  test('PORT가 정수 1..65535가 아니면 ConfigError', () => {
    for (const bad of ['abc', '0', '70000', '1.5', '']) {
      expect(() => loadConfig({ PORT: bad, STAGE: 'prod', APP_VERSION: 'x' })).toThrow(ConfigError);
    }
  });

  test('기본값: DATA_DIR=/data, CONTENT_FILE=/app/content/math.json', () => {
    const cfg = loadConfig({ PORT: '8080', STAGE: 'prod', APP_VERSION: 'abc' });
    expect(cfg).toMatchObject({
      port: 8080,
      stage: 'prod',
      version: 'abc',
      dataDir: '/data',
      contentFile: '/app/content/math.json',
    });
  });

  test('DATA_DIR와 CONTENT_FILE을 환경에서 받는다', () => {
    const cfg = loadConfig({ PORT: '1', STAGE: 'staging', APP_VERSION: 'x', DATA_DIR: '/d', CONTENT_FILE: '/c.json' });
    expect(cfg.dataDir).toBe('/d');
    expect(cfg.contentFile).toBe('/c.json');
  });
});

describe('정적 파일', () => {
  test('staticDir의 파일을 CSP와 함께 돌려준다', async () => {
    const dir = tmpDir();
    writeFileSync(join(dir, 'index.html'), '<p>hi</p>');
    const app = await buildApp(baseCfg({ staticDir: dir }));
    const r = await app.inject({ url: '/' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('hi');
    expect(r.headers['content-security-policy']).toContain("default-src 'self'");
    await app.close();
  });

  test('없는 경로(404)와 없는 staticDir에서도 CSP가 붙는다', async () => {
    const withDir = await buildApp(baseCfg({ staticDir: tmpDir() }));
    const r1 = await withDir.inject({ url: '/nope.js' });
    expect(r1.statusCode).toBe(404);
    expect(r1.headers['content-security-policy']).toContain("default-src 'self'");
    await withDir.close();

    const noDir = await buildApp(baseCfg({ staticDir: join(tmpDir(), 'missing') }));
    const r2 = await noDir.inject({ url: '/' });
    expect(r2.statusCode).toBe(404);
    expect(r2.headers['content-security-policy']).toContain("default-src 'self'");
    await noDir.close();
  });

  test('/api 아래 없는 경로는 JSON 404', async () => {
    const dir = tmpDir();
    mkdirSync(join(dir, 'api'));
    const app = await buildApp(baseCfg({ staticDir: dir }));
    const r = await app.inject({ url: '/api/none' });
    expect(r.statusCode).toBe(404);
    await app.close();
  });
});

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

test('start는 환경으로 서버를 띄우고 health에 답한다', async () => {
  const port = await freePort();
  const app = await start({ PORT: String(port), STAGE: 'staging', APP_VERSION: 'boot', DATA_DIR: tmpDir(), CONTENT_FILE: REAL_CONTENT });
  const res = await fetch(`http://127.0.0.1:${port}/api/health`);
  expect(await res.json()).toMatchObject({ ok: true, version: 'boot', stage: 'staging' });
  await app.close();
});
