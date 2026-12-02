import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type APIRequestContext, type Browser, devices, expect, type Page, test as base } from '@playwright/test';
import { clientOf, dragNextLooseIntoFrame, expectPieceAtLogic, slotXY, state, typePin } from './helpers.js';
import { firstLanIPv4 } from './lan.js';

// 세로 조각 통합 시험(T11). 다른 시험 파일과 서버·DB를 나누지 않으면 PIN 잠금과 진도가 섞이므로,
// 이 파일은 시험마다 자기 서버를 새 데이터 폴더로 띄운다(순서와 반복에 영향받지 않게). 실제 포인터 끌기로 푼다.
const PIN = '1234';
const STEP = 'math.b2.s2';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

interface App {
  origin: string;
  host: string;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '0.0.0.0', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });
}

const test = base.extend<{ app: App }>({
  app: [
    async ({}, use, testInfo) => {
      const insecure = testInfo.project.name === 'insecure';
      const lan = insecure ? firstLanIPv4() : null;
      if (insecure && lan === null) throw new Error('루프백이 아닌 IPv4 주소가 없어 비보안 출처 시험을 할 수 없다');
      const host = lan ?? '127.0.0.1';
      const port = await freePort();
      const dataDir = mkdtempSync(join(tmpdir(), 'mb-slice-'));
      let log = '';
      const child: ChildProcess = spawn(process.execPath, ['dist/server/main.js'], {
        env: { ...process.env, PORT: String(port), STAGE: 'staging', APP_VERSION: 'e2e', DATA_DIR: dataDir, CONTENT_FILE: 'content/math.slice.json' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child.stdout?.on('data', (d: Buffer) => (log += d.toString()));
      child.stderr?.on('data', (d: Buffer) => (log += d.toString()));
      const origin = `http://${host}:${port}`;
      const deadline = Date.now() + 20_000;
      for (;;) {
        try {
          if ((await fetch(`${origin}/api/health`)).ok) break;
        } catch {
          // 아직 안 떴다
        }
        if (Date.now() > deadline || child.exitCode !== null) throw new Error(`시험 서버가 뜨지 않았다: ${log.slice(0, 300)}`);
        await new Promise((r) => setTimeout(r, 200));
      }
      await use({ origin, host });
      child.kill('SIGTERM');
      rmSync(dataDir, { recursive: true, force: true });
    },
    { scope: 'test' },
  ],
});

/** 부모 PIN(없으면 만든다)을 맞춰 아이를 하나 만들고 id를 돌려준다. */
async function makeChild(api: APIRequestContext, name: string): Promise<string> {
  const { set } = await (await api.get('/api/pin/status')).json();
  if (!set) expect((await api.post('/api/pin/setup', { data: { pin: PIN } })).status()).toBe(201);
  const verify = await api.post('/api/pin/verify', { data: { pin: PIN } });
  expect(verify.status()).toBe(200);
  const { token } = await verify.json();
  const created = await api.post('/api/profiles', {
    headers: { 'x-parent-token': token },
    data: { name, icon: 'bear', defaults: { voice: false, interaction: 'drag' } },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).id;
}

const progressOf = async (api: APIRequestContext, id: string) => (await (await api.get(`/api/profiles/${id}/progress`)).json()) as Record<string, { state: string; cleanKeys: string[] }>;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|Refused to apply a stylesheet/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

interface Peek {
  problem: { a: number; b: number; sum: number };
}
/** 지금 풀고 있는 문제의 키. 단계 화면이 아니면(지도 등) 'map'. */
const keyNow = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mb = (window as unknown as { __mb?: { state(): Peek | null } }).__mb;
    const s = mb?.state() ?? null;
    if (s !== null) return `${s.problem.a}+${s.problem.b}`;
    return document.querySelector('[data-screen="map"]') !== null ? 'map' : 'transition'; // 화면이 바뀌는 중
  });

/** 단계 화면에서 지금 문제를 도움 없이 푼다(끌어서 틀을 채우고 맞는 카드). 푼 문제의 키를 돌려준다. */
async function solveOne(page: Page): Promise<string> {
  const { problem } = await state(page);
  const key = `${problem.a}+${problem.b}`;
  const toFill = 10 - problem.a;
  for (let i = 0; i < toFill; i++) {
    const d = await dragNextLooseIntoFrame(page);
    if (i < toFill - 1) {
      const t = slotXY(d.slot);
      await expectPieceAtLogic(page, d.id, t.x, t.y);
    }
  }
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
  await page.locator('[data-testid="cards"] .card').filter({ hasText: new RegExp(`^${problem.sum}$`) }).click();
  return key;
}

/** 방금 푼 문제가 끝나 다음 문제(또는 지도)로 넘어갈 때까지 기다린다. */
const waitNext = (page: Page, solved: string): Promise<void> =>
  expect.poll(async () => ['transition', solved].includes(await keyNow(page)), { timeout: 20_000 }).toBe(false);

/** 이미 센 문제와 겹치지 않는 문제가 나올 때까지 "다른 문제"를 누른다(같은 문제 키는 두 번 세지 않는다). */
async function skipUntilNew(page: Page, seen: string[]): Promise<void> {
  for (let i = 0; i < 30 && seen.includes(await keyNow(page)); i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  expect(seen).not.toContain(await keyNow(page));
}

async function openStepAs(page: Page, origin: string, id: string): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('debug', '1'));
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${origin}/#/step/${id}/${STEP}`);
  await expect(page.locator('[data-testid="stage-canvas"]')).toBeVisible();
  await page.waitForFunction(() => '__mb' in window && (window as unknown as { __mb: { state(): unknown } }).__mb.state() !== null);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('합쳐 볼까?');
}

/** 첫 실행부터 완주까지: PIN 두 번 → 아이 → 아이 고르기 → 이어서 하기 → 서로 다른 문제 3개 → 지도에서 완료. */
async function firstRunToComplete(page: Page, origin: string, name: string): Promise<string[]> {
  const errors = watchErrors(page);
  await page.addInitScript(() => localStorage.setItem('debug', '1'));
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${origin}/`);
  await expect(page.locator('[data-screen="setup"] .pin-title')).toContainText('PIN');
  await typePin(page, PIN);
  await expect(page.locator('.pin-title')).toContainText('한 번 더');
  await typePin(page, PIN);
  await page.locator('[data-testid="child-name"]').fill(name);
  await page.locator('[data-testid="child-submit"]').click();
  await expect(page.locator('[data-screen="profiles"]')).toBeVisible();
  await page.locator('.profile-card').click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect(page.locator('.dot[data-state="open"]')).toHaveAttribute('data-step', STEP);
  await page.locator('[data-testid="resume"]').click();
  await expect(page.locator('[data-screen="step"]')).toBeVisible();
  await page.waitForFunction(() => '__mb' in window && (window as unknown as { __mb: { state(): unknown } }).__mb.state() !== null);

  const solved: string[] = [];
  for (let i = 0; i < 3; i++) {
    const key = await solveOne(page);
    solved.push(key);
    await waitNext(page, key);
  }
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(`.dot[data-step="${STEP}"]`)).toHaveAttribute('data-state', 'complete');
  expect(errors).toEqual([]);
  return solved;
}

test('slice 완주: PIN → 아이 → 이어서 하기 → 서로 다른 문제 3개를 도움 없이 → 지도에서 b2.s2 완료', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const solved = await firstRunToComplete(page, app.origin, '시험아이');
  expect(new Set(solved).size).toBe(3);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const list = await (await api.get('/api/profiles')).json();
  const prog = await progressOf(api, list[0].id);
  expect(prog[STEP]?.state).toBe('complete');
  expect(prog[STEP]?.cleanKeys).toHaveLength(3);
  await api.dispose();
});

test('K9: 다른 UA 컨텍스트(android)로 같은 아이 → 같은 진도', async ({ browser, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, '교차시험');
  const sentDevices = new Set<string>();
  const track = (page: Page): void => {
    page.on('request', (r) => {
      if (r.method() === 'POST' && /\/events$/.test(r.url())) for (const ev of r.postDataJSON() as Array<{ device: string }>) sentDevices.add(ev.device);
    });
  };

  const a = await browser.newContext({ ...devices['Desktop Chrome'] });
  const pa = await a.newPage();
  track(pa);
  await openStepAs(pa, app.origin, id);
  const solvedA: string[] = [];
  for (let i = 0; i < 2; i++) {
    const key = await solveOne(pa);
    solvedA.push(key);
    await waitNext(pa, key);
  }
  await expect.poll(async () => (await progressOf(api, id))[STEP]?.cleanKeys.length, { timeout: 15_000 }).toBe(2);
  await a.close();

  const b = await browser.newContext({ ...devices['Desktop Chrome'], userAgent: ANDROID_UA });
  const pb = await b.newPage();
  track(pb);
  await pb.addInitScript(() => localStorage.setItem('debug', '1'));
  await pb.goto(`${app.origin}/#/map/${id}`);
  await expect(pb.locator('[data-screen="map"]')).toBeVisible();
  await expect(pb.locator(`.dot[data-step="${STEP}"]`)).toHaveAttribute('data-state', 'open'); // 아직 끝나지 않음: 2/3
  await pb.locator('[data-testid="resume"]').click();
  await pb.waitForFunction(() => '__mb' in window && (window as unknown as { __mb: { state(): unknown } }).__mb.state() !== null);
  await skipUntilNew(pb, solvedA); // 기기 B는 새 생성기라 A가 푼 문제가 또 나올 수 있다(같은 키는 한 번만 센다)
  const key = await solveOne(pb);
  await waitNext(pb, key);
  await expect(pb.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  await expect(pb.locator(`.dot[data-step="${STEP}"]`)).toHaveAttribute('data-state', 'complete'); // 2 + 1 = 3
  expect((await progressOf(api, id))[STEP]?.cleanKeys).toHaveLength(3);
  expect([...sentDevices].sort()).toEqual(['android', 'other']);
  await b.close();
  await api.dispose();
});

test('K7: 전 과정 요청 host가 모두 앱 host', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, '호스트시험');
  const hosts = new Set<string>();
  await page.addInitScript(() => localStorage.setItem('debug', '1')); // 처음 여는 문서부터 확인용 훅이 필요하다
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol === 'http:' || u.protocol === 'https:') hosts.add(u.host);
  });
  await page.goto(`${app.origin}/#/profiles`);
  await expect(page.locator('.profile-card').first()).toBeVisible();
  await page.goto(`${app.origin}/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await openStepAs(page, app.origin, id);
  const key = await solveOne(page);
  await waitNext(page, key);
  await expect.poll(async () => (await progressOf(api, id))[STEP]?.cleanKeys.length, { timeout: 15_000 }).toBe(1);
  expect(hosts.size).toBeGreaterThan(0);
  expect([...hosts]).toEqual([app.origin.replace('http://', '')]);
  await api.dispose();
});

test('연결 끊김: route.abort로 events 실패 → 화면 계속 진행 → 복구 후 서버 이벤트 수 = 보낸 수', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, '끊김시험');
  const attempted = new Set<string>(); // 보내려고 한 eventId(끊긴 것 포함)
  let accepted = 0;
  let duplicates = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && /\/events$/.test(r.url())) for (const ev of r.postDataJSON() as Array<{ eventId: string }>) attempted.add(ev.eventId);
  });
  page.on('response', async (r) => {
    if (r.request().method() === 'POST' && /\/events$/.test(r.url()) && r.ok()) {
      const body = (await r.json()) as { accepted: number; duplicates: number };
      accepted += body.accepted;
      duplicates += body.duplicates;
    }
  });
  const errors = watchErrors(page);
  await openStepAs(page, app.origin, id);

  const outboxSize = (): Promise<number> => page.evaluate(() => (JSON.parse(localStorage.getItem('outbox.v1') ?? '[]') as unknown[]).length);
  await expect.poll(outboxSize, { timeout: 15_000 }).toBe(0); // 시작 이벤트는 이미 서버에 갔다
  await expect.poll(() => accepted).toBeGreaterThan(0);
  const before = accepted;
  await page.route('**/api/profiles/*/events', (route) => route.abort('connectionfailed'));
  const k1 = await solveOne(page);
  await waitNext(page, k1); // 이벤트가 끊겨도 화면은 다음 문제로 간다
  await expect(page.locator('[data-testid="bubble"]')).toContainText('합쳐 볼까?');
  expect(accepted).toBe(before); // 끊긴 동안 서버가 받은 것은 없다
  expect(await outboxSize()).toBeGreaterThan(0); // 기기에 쌓여 있다

  await page.unroute('**/api/profiles/*/events'); // 복구
  const k2 = await solveOne(page); // 다음 문제가 끝날 때 보관함을 비운다
  await waitNext(page, k2);
  await expect.poll(outboxSize, { timeout: 30_000 }).toBe(0);
  await expect.poll(() => accepted - attempted.size, { timeout: 10_000 }).toBe(0); // 서버가 받은 수 = 보낸 서로 다른 이벤트 수(응답 본문을 읽는 중일 수 있어 기다린다)
  expect(accepted + duplicates).toBeGreaterThanOrEqual(attempted.size);
  expect((await progressOf(api, id))[STEP]?.cleanKeys).toHaveLength(2); // 끊긴 사이 푼 문제도 한 번씩만 세어졌다
  expect(errors).toEqual([]);
  await api.dispose();
});

test('비보안 출처: isSecureContext === false이고 완주와 이벤트 전송이 된다', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const sent = new Set<string>();
  page.on('request', (r) => {
    if (r.method() === 'POST' && /\/events$/.test(r.url())) for (const ev of r.postDataJSON() as Array<{ eventId: string }>) sent.add(ev.eventId);
  });
  await page.goto(`${app.origin}/`);
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
  expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined'); // 보안 컨텍스트 전용 API가 없는 환경이다
  const solved = await firstRunToComplete(page, app.origin, '비보안시험');
  expect(new Set(solved).size).toBe(3);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const list = await (await api.get('/api/profiles')).json();
  const prog = await progressOf(api, list[0].id);
  expect(prog[STEP]?.state).toBe('complete');
  expect(sent.size).toBeGreaterThan(6);
  await api.dispose();
});
