import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { makeApp } from './helpers.js';

test('POST /api/perf → perf.jsonl 한 줄', async () => {
  const h = await makeApp();
  const r = await h.app.inject({ method: 'POST', url: '/api/perf', payload: { msToMenu: 1234, device: 'ipad', ts: '2026-12-10T19:03:12+09:00' } });
  expect(r.statusCode).toBe(204);
  await h.app.inject({ method: 'POST', url: '/api/perf', payload: { msToMenu: 900.5, device: 'android', ts: '2026-12-10T19:05:00+09:00' } });
  const lines = readFileSync(join(h.cfg.dataDir, 'perf.jsonl'), 'utf8').trimEnd().split('\n');
  expect(lines).toHaveLength(2);
  expect(JSON.parse(lines[0] as string)).toEqual({ msToMenu: 1234, device: 'ipad', ts: '2026-12-10T19:03:12+09:00' });
  await h.app.close();
});

test('POST /api/perf: 형식이 틀리면 400이고 파일에 쓰지 않는다', async () => {
  const h = await makeApp();
  const bad = [{}, { msToMenu: '1', device: 'ipad', ts: 'x' }, { msToMenu: 1, device: 'toaster', ts: 'x' }, { msToMenu: -5, device: 'ipad', ts: 'x' }, { msToMenu: 1, device: 'ipad' }, [1]];
  for (const payload of bad) {
    expect((await h.app.inject({ method: 'POST', url: '/api/perf', payload: payload as object })).statusCode).toBe(400);
  }
  expect((await h.app.inject({ method: 'POST', url: '/api/perf', payload: 'plain', headers: { 'content-type': 'text/plain' } })).statusCode).toBe(400);
  await h.app.close();
});
