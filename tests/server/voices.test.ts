import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, test } from 'vitest';
import { loadConfig } from '../../src/server/config.js';
import { checkVoicePack, loadVoicePacks } from '../../src/server/voices.js';
import { makeVoicePack } from '../fixtures/voicePack.js';
import { createProfile, makeApp, newDataDir, setupPin } from './helpers.js';

const tmp = (): string => mkdtempSync(join(tmpdir(), 'voices-'));
const KEYS = ['안녕', '하나', '둘'];

describe('loadVoicePacks', () => {
  test('정상 팩 로드, id 형식·폴더 이름 불일치·예약 id(off, device)·label 길이·파일 이름 형식·없는 파일은 그 팩만 건너뛰고 로그', () => {
    const root = tmp();
    makeVoicePack(root, 'good-one', KEYS);
    makeVoicePack(root, 'mismatch', KEYS, { id: 'other' });
    makeVoicePack(root, 'off', KEYS);
    makeVoicePack(root, 'device', KEYS);
    makeVoicePack(root, 'UPPER', KEYS);
    makeVoicePack(root, 'empty-label', KEYS, { label: '' });
    makeVoicePack(root, 'long-label', KEYS, { label: 'x'.repeat(21) });
    makeVoicePack(root, 'bad-file', KEYS, { clips: { 안녕: 'abc.m4a' } });
    makeVoicePack(root, 'upper-file', KEYS, { clips: { 안녕: 'ABCDEF0123456789.m4a' } });
    makeVoicePack(root, 'missing-file', KEYS, { clips: { 안녕: '0123456789abcdef.m4a' } });
    makeVoicePack(root, 'no-clips', KEYS, { clips: [] });
    makeVoicePack(root, 'x'.repeat(33), KEYS, { id: 'x'.repeat(33) });
    makeVoicePack(root, '.prev-good', KEYS, { id: 'good-one' }); // 배포 도구의 임시 폴더는 조용히 무시
    mkdirSync(join(root, 'no-manifest'));
    mkdirSync(join(root, 'broken-json'));
    writeFileSync(join(root, 'broken-json', 'manifest.json'), '{nope');
    writeFileSync(join(root, 'stray-file.txt'), 'x');
    const logs: string[] = [];
    const packs = loadVoicePacks(root, (m) => logs.push(m));
    expect(packs.map((p) => p.id)).toEqual(['good-one']);
    expect(packs[0]).toMatchObject({ label: '시험 목소리', dir: join(root, 'good-one') });
    expect(Object.keys(packs[0]!.clips).sort()).toEqual([...KEYS].sort());
    // 건너뛴 팩 13개(폴더 아닌 파일은 팩이 아니다)마다 로그 한 줄
    expect(logs).toHaveLength(13);
    expect(logs.join('\n')).toContain('mismatch');
  });

  test('checkVoicePack verifyHash: 파일 이름이 바이트 sha256 앞 16자리와 같아야 통과(기본은 검사 안 함)', () => {
    const root = tmp();
    const good = makeVoicePack(root, 'good-hash', KEYS);
    expect(checkVoicePack(good.dir, { verifyHash: true }).errors).toEqual([]);
    // 이름 형식은 맞지만 내용과 무관한 이름(다른 바이트를 같은 이름으로 바꿔 친 경우)
    const bad = makeVoicePack(root, 'bad-hash', KEYS);
    writeFileSync(join(bad.dir, bad.clips['하나'] as string), 'tampered-bytes');
    expect(checkVoicePack(bad.dir).errors).toEqual([]); // 서버가 시작할 때 쓰는 기본 검사는 그대로(해시 계산 없음)
    const r = checkVoicePack(bad.dir, { verifyHash: true });
    expect(r.pack).toBeUndefined();
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain('하나');
    expect(r.errors[0]).toContain('sha256');
  });

  test('폴더가 없으면 []', () => {
    const logs: string[] = [];
    expect(loadVoicePacks(join(tmp(), 'nope'), (m) => logs.push(m))).toEqual([]);
    expect(logs).toEqual([]);
  });

  test('checkVoicePack: 오류를 전부 모아서 돌려준다(없는 폴더도)', () => {
    const root = tmp();
    const bad = makeVoicePack(root, 'bad', KEYS, { id: 'off', label: '', clips: { 안녕: 'zz.m4a', 둘: '0123456789abcdef.m4a' }, model: 5 });
    const r = checkVoicePack(bad.dir);
    expect(r.pack).toBeUndefined();
    expect(r.errors.length).toBeGreaterThanOrEqual(5);
    expect(checkVoicePack(join(root, 'none')).errors).toHaveLength(1);
    writeFileSync(join(root, 'a-file'), 'x');
    expect(checkVoicePack(join(root, 'a-file')).errors).toHaveLength(1);
    const nonObject = makeVoicePack(root, 'arr', KEYS);
    writeFileSync(join(nonObject.dir, 'manifest.json'), '[]');
    expect(checkVoicePack(nonObject.dir).errors).toHaveLength(1);
    const ok = makeVoicePack(root, 'ok', KEYS, { model: 'm', createdAt: '2026-12-03' });
    expect(checkVoicePack(ok.dir).errors).toEqual([]);
    expect(checkVoicePack(ok.dir).pack?.id).toBe('ok');
    // 빈 키·파일 자리에 폴더
    const dirFile = makeVoicePack(root, 'dir-file', KEYS, { clips: { '': '0123456789abcdef.m4a', 안녕: 'fedcba9876543210.m4a' } });
    mkdirSync(join(dirFile.dir, 'fedcba9876543210.m4a'));
    expect(checkVoicePack(dirFile.dir).errors.length).toBeGreaterThanOrEqual(2);
  });

  test('loadConfig는 VOICES_DIR을 읽고 기본은 /voices', () => {
    const env = { PORT: '1', STAGE: 'staging', APP_VERSION: 'v' };
    expect(loadConfig(env).voicesDir).toBe('/voices');
    expect(loadConfig({ ...env, VOICES_DIR: '/x/v' }).voicesDir).toBe('/x/v');
  });
});

describe('목소리 경로', () => {
  const setup = async () => {
    const root = tmp();
    const pack = makeVoicePack(root, 'dad', KEYS);
    makeVoicePack(root, 'mom', ['안녕']);
    const h = await makeApp({ voicesDir: root });
    return { h, pack, root };
  };

  test('GET /api/voices: [{id,label,clipCount}]', async () => {
    const { h } = await setup();
    const r = await h.app.inject({ url: '/api/voices' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual([
      { id: 'dad', label: '시험 목소리', clipCount: 3 },
      { id: 'mom', label: '시험 목소리', clipCount: 1 },
    ]);
    await h.app.close();
  });

  test('GET /api/voices: 팩이 없거나 voicesDir이 없으면 []', async () => {
    const h = await makeApp({ voicesDir: join(tmp(), 'nope') });
    expect((await h.app.inject({ url: '/api/voices' })).json()).toEqual([]);
    const h2 = await makeApp();
    expect((await h2.app.inject({ url: '/api/voices' })).json()).toEqual([]);
    await h.app.close();
    await h2.app.close();
  });

  test('GET index: Cache-Control "private, no-cache"; 없는 팩 404', async () => {
    const { h, pack } = await setup();
    const r = await h.app.inject({ url: '/api/voices/dad/index' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('private, no-cache');
    expect(r.json()).toEqual({ id: 'dad', clips: pack.clips });
    expect((await h.app.inject({ url: '/api/voices/nope/index' })).statusCode).toBe(404);
    expect((await h.app.inject({ url: '/api/voices/..%2Fx/index' })).statusCode).toBe(404);
    await h.app.close();
  });

  test('GET clip: audio/mp4, Cache-Control "private, max-age=31536000, immutable"; "../x", 대문자, 목록에 없는 이름 404', async () => {
    const { h, pack } = await setup();
    const file = pack.clips['안녕']!;
    const r = await h.app.inject({ url: '/api/voices/dad/clips/' + file });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('audio/mp4');
    expect(r.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    expect(r.headers['content-security-policy']).toContain("default-src 'self'");
    expect(r.rawPayload.toString()).toBe('synthetic-bytes:안녕');
    const get = async (url: string) => (await h.app.inject({ url })).statusCode;
    expect(await get('/api/voices/dad/clips/..%2Fmanifest.json')).toBe(404);
    expect(await get('/api/voices/dad/clips/..%2F..%2Fx')).toBe(404);
    expect(await get('/api/voices/dad/clips/' + file.toUpperCase())).toBe(404);
    expect(await get('/api/voices/dad/clips/0123456789abcdef.m4a')).toBe(404); // 형식은 맞지만 목록에 없음
    expect(await get('/api/voices/dad/clips/manifest.json')).toBe(404);
    expect(await get('/api/voices/nope/clips/' + file)).toBe(404);
    // 다른 팩의 파일 이름으로는 받을 수 없다
    const moms = (await h.app.inject({ url: '/api/voices/mom/index' })).json() as { clips: Record<string, string> };
    expect(await get('/api/voices/dad/clips/' + moms.clips['안녕']!)).toBe(200); // 내용이 같으면 이름도 같다(같은 키)
    await h.app.close();
  });

  test('팩이 지워져 파일이 사라졌으면 clip은 404(서버는 죽지 않는다)', async () => {
    const { h, pack, root } = await setup();
    rmSync(join(root, 'dad'), { recursive: true });
    expect((await h.app.inject({ url: '/api/voices/dad/clips/' + pack.clips['안녕']! })).statusCode).toBe(404);
    await h.app.close();
  });
});

describe('PUT /api/profiles/:id/voice (PIN 없음)', () => {
  const setup = async () => {
    const root = tmp();
    makeVoicePack(root, 'dad', KEYS);
    const h = await makeApp({ voicesDir: root });
    const token = await setupPin(h);
    const id = await createProfile(h, token, '아이1', 'tap');
    const put = (url: string, payload: unknown) => h.app.inject({ method: 'PUT', url, payload: payload as object });
    return { h, token, id, put };
  };

  test('토큰 없이 off·device·설치된 id → 200, 모르는 id·다른 키 → 400, interaction은 그대로', async () => {
    const { h, id, put } = await setup();
    for (const voice of ['off', 'device', 'dad']) {
      const r = await put('/api/profiles/' + id + '/voice', { voice });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({ settings: { voice, interaction: 'tap' } });
    }
    const list = (await h.app.inject({ url: '/api/profiles' })).json() as Array<{ settings: unknown }>;
    expect(list[0]?.settings).toEqual({ voice: 'dad', interaction: 'tap' });
    for (const body of [{ voice: 'ghost' }, { voice: true }, { voice: 1 }, { voice: 'DAD' }, {}, { interaction: 'drag' }, { voice: 'off', interaction: 'drag' }]) {
      expect((await put('/api/profiles/' + id + '/voice', body)).statusCode).toBe(400);
    }
    expect((await put('/api/profiles/nope/voice', { voice: 'off' })).statusCode).toBe(404);
    const after = (await h.app.inject({ url: '/api/profiles' })).json() as Array<{ settings: unknown }>;
    expect(after[0]?.settings).toEqual({ voice: 'dad', interaction: 'tap' });
    await h.app.close();
  });
});

describe('설정 형식', () => {
  test('PUT /settings(🔒): voice가 있으면 400, interaction만이면 200', async () => {
    const { h, token, id } = await (async () => {
      const h = await makeApp();
      const token = await setupPin(h);
      return { h, token, id: await createProfile(h, token) };
    })();
    const put = (payload: unknown) =>
      h.app.inject({ method: 'PUT', url: '/api/profiles/' + id + '/settings', headers: { 'x-parent-token': token }, payload: payload as object });
    expect((await put({ voice: 'off' })).statusCode).toBe(400);
    expect((await put({ voice: true })).statusCode).toBe(400);
    expect((await put({ interaction: 'tap', voice: 'off' })).statusCode).toBe(400);
    expect((await put({})).statusCode).toBe(400);
    expect((await put({ interaction: 'swipe' })).statusCode).toBe(400);
    expect((await put({ interaction: 'tap' })).statusCode).toBe(200);
    expect(((await h.app.inject({ url: '/api/profiles' })).json() as Array<{ settings: unknown }>)[0]?.settings).toEqual({ voice: 'device', interaction: 'tap' });
    await h.app.close();
  });

  test('설정 이주: settings_json voice:true·false 모두 → "device"', async () => {
    const dataDir = newDataDir();
    const first = await makeApp({ dataDir });
    await first.app.close();
    const db = new Database(join(dataDir, 'mathbook.sqlite'));
    const ins = db.prepare('INSERT INTO profiles (id, name, icon, settings_json) VALUES (?, ?, ?, ?)');
    ins.run('a', 'A', 'star', JSON.stringify({ voice: true, interaction: 'drag' }));
    ins.run('b', 'B', 'star', JSON.stringify({ voice: false, interaction: 'tap' }));
    ins.run('c', 'C', 'star', JSON.stringify({ voice: 'off', interaction: 'tap' }));
    db.close();
    const h = await makeApp({ dataDir });
    const list = (await h.app.inject({ url: '/api/profiles' })).json() as Array<{ id: string; settings: unknown }>;
    expect(list.map((p) => p.settings)).toEqual([
      { voice: 'device', interaction: 'drag' },
      { voice: 'device', interaction: 'tap' },
      { voice: 'off', interaction: 'tap' },
    ]);
    await h.app.close();
  });

  test('POST /api/profiles: defaults.voice 생략 → "device", boolean도 device, 문자열은 off·device·설치된 id만', async () => {
    const root = tmp();
    makeVoicePack(root, 'dad', KEYS);
    const h = await makeApp({ voicesDir: root });
    const headers = { 'x-parent-token': await setupPin(h) };
    const make = async (defaults: unknown) => {
      const r = await h.app.inject({ method: 'POST', url: '/api/profiles', headers, payload: { name: '아이', icon: 'star', defaults } as object });
      return r;
    };
    expect((await make({ interaction: 'drag' })).statusCode).toBe(201);
    expect((await make({ voice: true, interaction: 'drag' })).statusCode).toBe(201);
    expect((await make({ voice: 'off', interaction: 'drag' })).statusCode).toBe(201);
    expect((await make({ voice: 'dad', interaction: 'tap' })).statusCode).toBe(201);
    expect((await make({ voice: 'ghost', interaction: 'tap' })).statusCode).toBe(400);
    expect((await make({ voice: 3, interaction: 'tap' })).statusCode).toBe(400);
    expect((await make({ voice: 'off' })).statusCode).toBe(400);
    const list = (await h.app.inject({ url: '/api/profiles' })).json() as Array<{ settings: unknown }>;
    expect(list.map((p) => p.settings)).toEqual([
      { voice: 'device', interaction: 'drag' },
      { voice: 'device', interaction: 'drag' },
      { voice: 'off', interaction: 'drag' },
      { voice: 'dad', interaction: 'tap' },
    ]);
    await h.app.close();
  });
});
