import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config.js';
import { REAL_CONTENT } from '../fixtures/paths.js';

const cfg = (extra: Partial<ServerConfig> = {}): ServerConfig => ({
  port: 0,
  stage: 'staging',
  version: 'test',
  dataDir: mkdtempSync(join(tmpdir(), 'probe-test-')),
  contentFile: REAL_CONTENT,
  staticDir: join(tmpdir(), 'no-such-static-dir'),
  ...extra,
});

const post = (app: Awaited<ReturnType<typeof buildApp>>, payload: string) =>
  app.inject({ method: 'POST', url: '/api/probe-report', headers: { 'content-type': 'application/json' }, payload });

test('staging: probe-report 204, jsonl에 한 줄, receivedAt 포함', async () => {
  const c = cfg({ now: () => Date.UTC(2026, 11, 2, 3, 0, 0) });
  const app = await buildApp(c);
  const r = await post(app, JSON.stringify({ test: true }));
  expect(r.statusCode).toBe(204);
  const lines = readFileSync(join(c.dataDir, 'probe-reports.jsonl'), 'utf8').trimEnd().split('\n');
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0] as string)).toEqual({ receivedAt: '2026-12-02T03:00:00.000Z', report: { test: true } });
  await app.close();
});

test('시계를 주지 않으면 현재 시각을 쓰고, 두 번 보내면 두 줄', async () => {
  const c = cfg();
  const app = await buildApp(c);
  await post(app, '{"n":1}');
  await post(app, '{"n":2}');
  const lines = readFileSync(join(c.dataDir, 'probe-reports.jsonl'), 'utf8').trimEnd().split('\n');
  expect(lines).toHaveLength(2);
  expect(Number.isNaN(Date.parse(JSON.parse(lines[1] as string).receivedAt))).toBe(false);
  await app.close();
});

test('데이터 폴더가 아직 없어도 만들어서 기록한다', async () => {
  const c = cfg();
  c.dataDir = join(c.dataDir, 'nested', 'data');
  const app = await buildApp(c);
  expect((await post(app, '{"a":1}')).statusCode).toBe(204);
  expect(existsSync(join(c.dataDir, 'probe-reports.jsonl'))).toBe(true);
  await app.close();
});

test('prod: probe-report 404, 아무것도 기록하지 않는다', async () => {
  const c = cfg({ stage: 'prod' });
  const app = await buildApp(c);
  const r = await post(app, '{"test":true}');
  expect(r.statusCode).toBe(404);
  expect(existsSync(join(c.dataDir, 'probe-reports.jsonl'))).toBe(false);
  await app.close();
});

test('prod: /probe.html·/probe-sw.js는 404, staging은 내주고, 앱(index.html)은 prod에서도 내준다', async () => {
  const staticDir = mkdtempSync(join(tmpdir(), 'probe-static-'));
  for (const f of ['probe.html', 'probe-sw.js', 'index.html']) writeFileSync(join(staticDir, f), f);
  const prod = await buildApp(cfg({ stage: 'prod', staticDir }));
  expect((await prod.inject({ url: '/probe.html' })).statusCode).toBe(404);
  expect((await prod.inject({ url: '/probe.html?x=1' })).statusCode).toBe(404);
  expect((await prod.inject({ url: '/probe-sw.js' })).statusCode).toBe(404);
  expect((await prod.inject({ url: '/index.html' })).statusCode).toBe(200);
  await prod.close();
  const staging = await buildApp(cfg({ staticDir }));
  expect((await staging.inject({ url: '/probe.html' })).statusCode).toBe(200);
  expect((await staging.inject({ url: '/probe-sw.js' })).statusCode).toBe(200);
  await staging.close();
});

test('16KB 초과 413, 16KB 정확히는 통과', async () => {
  const c = cfg();
  const app = await buildApp(c);
  const wrap = (bytes: number): string => {
    const overhead = '{"p":""}'.length;
    return `{"p":"${'x'.repeat(bytes - overhead)}"}`;
  };
  const over = await post(app, wrap(16 * 1024 + 1));
  expect(over.statusCode).toBe(413);
  const exact = await post(app, wrap(16 * 1024));
  expect(exact.statusCode).toBe(204);
  await app.close();
});

describe('잘못된 본문', () => {
  test('JSON 객체가 아니면 400(배열, 문자열, null)', async () => {
    const app = await buildApp(cfg());
    for (const body of ['[1,2]', '"text"', 'null', '3']) {
      expect((await post(app, body)).statusCode).toBe(400);
    }
    await app.close();
  });

  test('깨진 JSON도 400', async () => {
    const app = await buildApp(cfg());
    expect((await post(app, '{oops')).statusCode).toBe(400);
    await app.close();
  });
});
