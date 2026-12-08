import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Fastify from 'fastify';
import { expect, test } from 'vitest';
import { openDb } from '../../src/server/db.js';
import { registerPin, TOKEN_TTL_MS } from '../../src/server/pin.js';
import { makeApp, newDataDir, setupPin, verifyPin } from './helpers.js';

const verify = (h: Awaited<ReturnType<typeof makeApp>>, pin: string) =>
  h.app.inject({ method: 'POST', url: '/api/pin/verify', payload: { pin } });

test('PIN setup 201, 두 번째 409, 형식 오류 400', async () => {
  const h = await makeApp();
  expect((await h.app.inject({ url: '/api/pin/status' })).json()).toEqual({ set: false });
  for (const bad of ['123', '12345', 'abcd', '', 1234]) {
    const r = await h.app.inject({ method: 'POST', url: '/api/pin/setup', payload: { pin: bad } });
    expect(r.statusCode).toBe(400);
  }
  expect((await h.app.inject({ method: 'POST', url: '/api/pin/setup', payload: { pin: '4821' } })).statusCode).toBe(201);
  expect((await h.app.inject({ method: 'POST', url: '/api/pin/setup', payload: { pin: '1111' } })).statusCode).toBe(409);
  expect((await h.app.inject({ url: '/api/pin/status' })).json()).toEqual({ set: true });
  await h.app.close();
});

test('PIN 설정 전 verify는 409, 형식 오류 verify는 400', async () => {
  const h = await makeApp();
  expect((await verify(h, '4821')).statusCode).toBe(409);
  await setupPin(h);
  expect((await verify(h, 'xx')).statusCode).toBe(400);
  await h.app.close();
});

test('틀린 PIN 4번 → 401 remaining 4..1, 5번째 → 423 retryAfterSec 60', async () => {
  const h = await makeApp();
  await setupPin(h);
  for (const remaining of [4, 3, 2, 1]) {
    const r = await verify(h, '0000');
    expect(r.statusCode).toBe(401);
    expect(r.json()).toEqual({ remaining });
  }
  const fifth = await verify(h, '0000');
  expect(fifth.statusCode).toBe(423);
  expect(fifth.json()).toEqual({ retryAfterSec: 60 });
  await h.app.close();
});

test('잠긴 동안에는 맞는 PIN도 423, 60초 뒤 200 + token', async () => {
  const h = await makeApp();
  await setupPin(h);
  for (let i = 0; i < 5; i++) await verify(h, '0000');
  h.clock.t += 20_000;
  const during = await verify(h, '4821');
  expect(during.statusCode).toBe(423);
  expect(during.json()).toEqual({ retryAfterSec: 40 });
  h.clock.t += 40_000;
  const after = await verify(h, '4821');
  expect(after.statusCode).toBe(200);
  const body = after.json() as { token: string; expiresInSec: number };
  expect(body.expiresInSec).toBe(600);
  expect(body.token).toMatch(/^[0-9a-f]{64}$/);
  // 잠금이 풀린 뒤 실패 횟수는 처음부터 센다
  expect((await verify(h, '0000')).json()).toEqual({ remaining: 4 });
  await h.app.close();
});

test('동시에 틀린 PIN 30번 → 401은 4번뿐, 나머지 423, 바로 뒤 맞는 PIN도 423', async () => {
  const h = await makeApp();
  await setupPin(h);
  const rs = await Promise.all(Array.from({ length: 30 }, () => verify(h, '0000')));
  const codes = rs.map((r) => r.statusCode);
  expect(codes.filter((c) => c === 401)).toHaveLength(4);
  expect(codes.filter((c) => c === 423)).toHaveLength(26);
  expect((await verify(h, '4821')).statusCode).toBe(423);
  // 틀린 요청과 맞는 요청이 섞여 동시에 와도 잠긴 뒤에는 토큰이 나가지 않는다
  const mixed = await Promise.all([verify(h, '4821'), verify(h, '0000'), verify(h, '4821')]);
  expect(mixed.map((r) => r.statusCode)).toEqual([423, 423, 423]);
  await h.app.close();
});

test('동시에 PIN setup 두 번 → 201 하나, 409 하나(500 없음)', async () => {
  const h = await makeApp();
  const post = (pin: string) => h.app.inject({ method: 'POST', url: '/api/pin/setup', payload: { pin } });
  const codes = (await Promise.all([post('4821'), post('1111'), post('2222')])).map((r) => r.statusCode).sort();
  expect(codes).toEqual([201, 409, 409]);
  await h.app.close();
});

test('성공하면 실패 횟수가 0으로 돌아간다', async () => {
  const h = await makeApp();
  await setupPin(h);
  await verify(h, '0000');
  await verify(h, '0000');
  expect((await verify(h, '4821')).statusCode).toBe(200);
  expect((await verify(h, '0000')).json()).toEqual({ remaining: 4 });
  await h.app.close();
});

test('잠금은 같은 DATA_DIR로 앱을 다시 만들어도 유지(새로고침·다른 기기 우회 불가)', async () => {
  const dataDir = newDataDir();
  const first = await makeApp({ dataDir });
  await setupPin(first);
  for (let i = 0; i < 5; i++) await verify(first, '0000');
  await first.app.close();
  const second = await makeApp({ dataDir, clock: first.clock });
  const r = await verify(second, '4821');
  expect(r.statusCode).toBe(423);
  expect(r.json()).toEqual({ retryAfterSec: 60 });
  // 재시작하면 토큰은 사라지지만 PIN은 남아 있다
  second.clock.t += 60_000;
  expect((await verify(second, '4821')).statusCode).toBe(200);
  await second.app.close();
});

test('DB 파일에 PIN 원문이 없다', async () => {
  const dataDir = newDataDir();
  const h = await makeApp({ dataDir });
  await setupPin(h, '4821');
  await verify(h, '0000');
  await h.app.close();
  const files = readdirSync(dataDir).filter((f) => f.startsWith('mathbook.sqlite'));
  expect(files).toContain('mathbook.sqlite');
  for (const f of files) {
    expect(readFileSync(join(dataDir, f)).includes(Buffer.from('4821'))).toBe(false);
  }
});

test('토큰 만료(601초 뒤) 403, 600초 안에는 유효', async () => {
  const h = await makeApp();
  const token = await setupPin(h);
  const call = () => h.app.inject({ method: 'PUT', url: '/api/profiles/none', headers: { 'x-parent-token': token }, payload: { name: 'x' } });
  h.clock.t += 600_000;
  expect((await call()).statusCode).toBe(404); // 토큰은 통과, 프로필이 없음
  h.clock.t += 1_000;
  expect((await call()).statusCode).toBe(403);
  const fresh = await verifyPin(h, '4821');
  expect(fresh).not.toBe(token);
  await h.app.close();
});

test('만료된 부모 토큰은 발급할 때와 검사할 때 저장소(Map)에서 지운다', async () => {
  const clock = { t: 1_800_000_000_000 };
  const app = Fastify();
  const store = new Map<string, number>(); // 시험이 저장소를 직접 들여다본다(운영 인터페이스에는 노출하지 않는다)
  const pin = registerPin(app, openDb(newDataDir()), () => clock.t, store);
  app.get('/guarded', { onRequest: pin.requireParent }, async () => ({ ok: true }));
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  expect((await post('/api/pin/setup', { pin: '4821' })).statusCode).toBe(201);
  const tokens: string[] = [];
  for (let i = 0; i < 3; i++) tokens.push(((await post('/api/pin/verify', { pin: '4821' })).json() as { token: string }).token);
  expect(store.size).toBe(3);

  // 유효 시간이 지나면: 새 토큰을 발급하는 순간 만료된 셋이 정리된다
  clock.t += TOKEN_TTL_MS + 1;
  const fresh = ((await post('/api/pin/verify', { pin: '4821' })).json() as { token: string }).token;
  expect(store.size).toBe(1);
  expect((await app.inject({ url: '/guarded', headers: { 'x-parent-token': fresh } })).statusCode).toBe(200);
  expect((await app.inject({ url: '/guarded', headers: { 'x-parent-token': tokens[0] as string } })).statusCode).toBe(403);

  // 검사 때도 정리한다: 발급 없이 시간만 지나도 다음 검사에서 비워진다
  clock.t += TOKEN_TTL_MS + 1;
  expect((await app.inject({ url: '/guarded', headers: { 'x-parent-token': fresh } })).statusCode).toBe(403);
  expect(store.size).toBe(0);
  await app.close();
});
