import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { loadConfig } from '../../src/server/config.js';
import { createProfile, makeApp, newDataDir, setupPin } from './helpers.js';

const seedFile = (entries: unknown): string => {
  const f = join(mkdtempSync(join(tmpdir(), 'seed-')), 'profiles.json');
  writeFileSync(f, typeof entries === 'string' ? entries : JSON.stringify(entries));
  return f;
};
const list = async (h: Awaited<ReturnType<typeof makeApp>>) => (await h.app.inject({ url: '/api/profiles' })).json();

test('POST /api/profiles 🔒: 토큰이 있으면 201, 목록에 나타남', async () => {
  const h = await makeApp();
  expect(await list(h)).toEqual([]);
  const token = await setupPin(h);
  const id = await createProfile(h, token, '아이1', 'tap');
  expect(await list(h)).toEqual([{ id, name: '아이1', icon: 'star', settings: { voice: false, interaction: 'tap' } }]);
  await h.app.close();
});

test('POST /api/profiles: 잘못된 본문은 400', async () => {
  const h = await makeApp();
  const headers = { 'x-parent-token': await setupPin(h) };
  const bad = [
    {},
    { name: '', icon: 'a', defaults: { voice: false, interaction: 'drag' } },
    { name: 'a', icon: 5, defaults: { voice: false, interaction: 'drag' } },
    { name: 'a', icon: 'a', defaults: { voice: 'yes', interaction: 'drag' } },
    { name: 'a', icon: 'a', defaults: { voice: false, interaction: 'swipe' } },
    { name: 'a', icon: 'a' },
    { name: 'x'.repeat(41), icon: 'a', defaults: { voice: false, interaction: 'drag' } },
  ];
  for (const payload of bad) {
    expect((await h.app.inject({ method: 'POST', url: '/api/profiles', headers, payload })).statusCode).toBe(400);
  }
  expect(await list(h)).toEqual([]);
  await h.app.close();
});

test('PUT /api/profiles/:id: 이름·아이콘 변경, 400/404', async () => {
  const h = await makeApp();
  const headers = { 'x-parent-token': await setupPin(h) };
  const id = await createProfile(h, headers['x-parent-token']);
  const put = (url: string, payload: unknown) => h.app.inject({ method: 'PUT', url, headers, payload: payload as object });
  expect((await put('/api/profiles/' + id, { name: '새이름' })).statusCode).toBe(200);
  expect((await put('/api/profiles/' + id, { icon: 'moon' })).statusCode).toBe(200);
  expect(await list(h)).toEqual([{ id, name: '새이름', icon: 'moon', settings: { voice: false, interaction: 'drag' } }]);
  expect((await put('/api/profiles/' + id, {})).statusCode).toBe(400);
  expect((await put('/api/profiles/' + id, { name: '' })).statusCode).toBe(400);
  expect((await put('/api/profiles/' + id, { icon: 3 })).statusCode).toBe(400);
  expect((await put('/api/profiles/nope', { name: 'a' })).statusCode).toBe(404);
  await h.app.close();
});

test('PUT /api/profiles/:id/settings: 일부만 바꿔도 나머지는 유지, 400/404', async () => {
  const h = await makeApp();
  const token = await setupPin(h);
  const headers = { 'x-parent-token': token };
  const id = await createProfile(h, token);
  const put = (url: string, payload: unknown) => h.app.inject({ method: 'PUT', url, headers, payload: payload as object });
  expect((await put('/api/profiles/' + id + '/settings', { voice: true })).statusCode).toBe(200);
  expect(((await list(h)) as Array<{ settings: unknown }>)[0]?.settings).toEqual({ voice: true, interaction: 'drag' });
  expect((await put('/api/profiles/' + id + '/settings', { interaction: 'tap' })).statusCode).toBe(200);
  expect(((await list(h)) as Array<{ settings: unknown }>)[0]?.settings).toEqual({ voice: true, interaction: 'tap' });
  expect((await put('/api/profiles/' + id + '/settings', {})).statusCode).toBe(400);
  expect((await put('/api/profiles/' + id + '/settings', { interaction: 'swipe' })).statusCode).toBe(400);
  expect((await put('/api/profiles/' + id + '/settings', { voice: 1 })).statusCode).toBe(400);
  expect((await put('/api/profiles/nope/settings', { voice: true })).statusCode).toBe(404);
  await h.app.close();
});

test('시드 파일 upsert: 이름 갱신, settings 유지', async () => {
  const dataDir = newDataDir();
  const seed = (name: string) =>
    seedFile([{ id: 'c1', name, icon: 'star', defaults: { voice: false, interaction: 'drag' } }]);
  const first = await makeApp({ dataDir, profilesSeedFile: seed('아이1') });
  const token = await setupPin(first);
  await first.app.inject({
    method: 'PUT',
    url: '/api/profiles/c1/settings',
    headers: { 'x-parent-token': token },
    payload: { interaction: 'tap', voice: true },
  });
  await first.app.close();
  const second = await makeApp({ dataDir, profilesSeedFile: seed('이름바뀜') });
  expect(await list(second)).toEqual([{ id: 'c1', name: '이름바뀜', icon: 'star', settings: { voice: true, interaction: 'tap' } }]);
  await second.app.close();
});

test('시드 파일이 없거나 형식이 틀리면 buildApp이 실패한다', async () => {
  await expect(makeApp({ profilesSeedFile: join(tmpdir(), 'no-such-seed.json') })).rejects.toThrow(/PROFILES_SEED_FILE/);
  await expect(makeApp({ profilesSeedFile: seedFile('not json') })).rejects.toThrow(/PROFILES_SEED_FILE/);
  await expect(makeApp({ profilesSeedFile: seedFile({ a: 1 }) })).rejects.toThrow(/PROFILES_SEED_FILE/);
  await expect(makeApp({ profilesSeedFile: seedFile([{ id: 'c1' }]) })).rejects.toThrow(/PROFILES_SEED_FILE/);
});

test('config/profiles.example.json은 아이1·아이2만 담고 시작할 때 읽힌다', async () => {
  const h = await makeApp({ profilesSeedFile: join(process.cwd(), 'config/profiles.example.json') });
  expect(((await list(h)) as Array<{ name: string }>).map((p) => p.name)).toEqual(['아이1', '아이2']);
  await h.app.close();
});

test('loadConfig는 PROFILES_SEED_FILE을 읽는다', () => {
  const env = { PORT: '1', STAGE: 'staging', APP_VERSION: 'v' };
  expect(loadConfig(env).profilesSeedFile).toBeUndefined();
  expect(loadConfig({ ...env, PROFILES_SEED_FILE: '/x/y.json' }).profilesSeedFile).toBe('/x/y.json');
  expect(loadConfig({ ...env, PROFILES_SEED_FILE: '' }).profilesSeedFile).toBeUndefined();
});

test('GET /progress, POST /events는 없는 프로필이면 404', async () => {
  const h = await makeApp();
  expect((await h.app.inject({ url: '/api/profiles/nope/progress' })).statusCode).toBe(404);
  expect((await h.app.inject({ method: 'POST', url: '/api/profiles/nope/events', payload: [] })).statusCode).toBe(404);
  await h.app.close();
});
