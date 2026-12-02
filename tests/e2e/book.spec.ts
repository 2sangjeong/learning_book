import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type APIRequestContext, expect, type Page, test as base } from '@playwright/test';
import { makeQuickContent } from '../../scripts/make-quick-content.js';
import { loadContentFile } from '../../src/content/loader.js';
import { REAL_CONTENT } from '../fixtures/paths.js';
import { typePin } from './helpers.js';
import { type App, startApp } from './server.js';

// 권 완료(T19): 1권을 끝내면 조용한 카드가 한 번만 뜨고, 이후 지도에 도장·조형물이 남는다. 부모 보기는 PIN 뒤에서 표를 보여 준다.
// 숙달 횟수만 1로 낮춘 임시 내용을 쓰고, 1권 1~4단계의 풀이·부모 확인은 API로 채운다(각 활동 화면은 steps.spec이 시험한다).
const PIN = '1234';
const BOOK1 = ['math.b1.s1', 'math.b1.s2', 'math.b1.s3', 'math.b1.s4'];
const SHOTS = process.env['BOOK_SHOT_DIR'];

let quickFile = '';
let tmpDir = '';
base.beforeAll(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'mb-book-'));
  quickFile = join(tmpDir, 'math.quick.json');
  writeFileSync(quickFile, JSON.stringify(makeQuickContent(loadContentFile(REAL_CONTENT))));
});
base.afterAll(() => rmSync(tmpDir, { recursive: true, force: true }));

const test = base.extend<{ app: App }>({
  app: [
    async ({}, use) => {
      const { app, stop } = await startApp(quickFile);
      await use(app);
      stop();
    },
    { scope: 'test' },
  ],
});

/** PIN을 정하고 아이를 만든 뒤, 1권 4단계를 모두 끝낸다(마지막 확인 대기 단계는 부모 확인까지). 아이 id를 돌려준다. */
async function finishBook1(api: APIRequestContext, upTo = BOOK1.length): Promise<string> {
  expect((await api.post('/api/pin/setup', { data: { pin: PIN } })).status()).toBe(201);
  const { token } = await (await api.post('/api/pin/verify', { data: { pin: PIN } })).json();
  const parent = { 'x-parent-token': token as string };
  const created = await api.post('/api/profiles', { headers: parent, data: { name: '시험아이', icon: 'bear', defaults: { voice: false, interaction: 'drag' } } });
  const id = (await created.json()).id as string;
  for (const [i, stepId] of BOOK1.slice(0, upTo).entries()) {
    const ev = {
      eventId: `seed-${i}`, ts: new Date().toISOString(), device: 'ipad', stepId, type: 'answer',
      value: 1, correct: true, helpShown: false, problemKey: `k${i}`, msSinceProblemStart: 4000 + i * 1000,
    };
    expect((await (await api.post(`/api/profiles/${id}/events`, { data: [ev] })).json()).accepted).toBe(1);
    if (stepId === 'math.b1.s3') {
      expect((await api.post(`/api/profiles/${id}/steps/${stepId}/confirm`, { headers: { ...parent, 'x-device': 'ipad' } })).status()).toBe(200);
    }
  }
  return id;
}

const bookCompleteCount = async (api: APIRequestContext, id: string) => (await (await api.get(`/api/profiles/${id}/achievements`)).json()).bookIds.length as number;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|Refused to apply a stylesheet/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

test('1권 완주: 카드 한 번 → 지도에 도장·조형물 → 새로고침해도 카드 없이 도장 유지, 2권은 열림', async ({ page, playwright, app }) => {
  test.setTimeout(60_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await finishBook1(api);
  const errors = watchErrors(page);
  const imgFailures: string[] = [];
  page.on('response', (r) => {
    if (/\.svg$/.test(r.url()) && r.status() >= 400) imgFailures.push(r.url());
  });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${app.origin}/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  const card = page.locator('[data-testid="book-card"]');
  await expect(card).toBeVisible();
  await expect(card.locator('img')).toHaveCount(2); // 도장 + 조형물
  await expect.poll(() => bookCompleteCount(api, id), { timeout: 10_000 }).toBe(1);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'book-card.png') });
  await page.locator('[data-testid="book-card-close"]').click();
  await expect(card).toHaveCount(0);
  const b1 = page.locator('[data-book="math.b1"]');
  await expect(b1.locator('[data-testid="stamp"]')).toBeVisible();
  await expect(b1.locator('[data-testid="sculpture"]')).toBeVisible();
  await expect(page.locator('[data-book="math.b2"] [data-testid="stamp"]')).toHaveCount(0);
  await expect(page.locator('.dot[data-step="math.b2.s1"]')).toHaveAttribute('data-state', 'open');
  await expect(page.locator('[data-book="math.b3"]')).toContainText('곧 열려요');
  // 그림이 실제로 그려졌다(깨진 이미지가 아니다)
  expect(await b1.locator('[data-testid="sculpture"]').evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await b1.locator('[data-testid="stamp"]').evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'book-map.png') });

  await page.reload();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect(b1.locator('[data-testid="stamp"]')).toBeVisible();
  await page.waitForTimeout(800); // 카드가 늦게 뜨는지 본다
  await expect(card).toHaveCount(0);
  expect(await bookCompleteCount(api, id)).toBe(1);
  expect(imgFailures).toEqual([]);
  expect(errors).toEqual([]);
  await api.dispose();
});

test('1권을 다 끝내지 않았으면 카드도 도장도 없다', async ({ page, playwright, app }) => {
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await finishBook1(api, 2);
  await page.goto(`${app.origin}/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator('[data-testid="book-card"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="stamp"]')).toHaveCount(0);
  expect(await bookCompleteCount(api, id)).toBe(0);
  await api.dispose();
});

test('부모 보기: PIN을 눌러야 열리고, 단계별 표에 시도·같이 세기·평균 시간·완료일·확인 기록이 나온다', async ({ page, playwright, app }) => {
  test.setTimeout(60_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await finishBook1(api);
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${app.origin}/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await page.locator('[data-testid="book-card-close"]').click();
  await page.locator('[data-testid="adult"]').click();
  await expect(page.locator('.pin-pad')).toBeVisible();
  await expect(page.locator('[data-screen="parent"]')).toHaveCount(0); // PIN 전에는 보이지 않는다
  await typePin(page, PIN);
  await page.locator('[data-testid="to-parent"]').click();
  await expect(page.locator('[data-screen="parent"]')).toBeVisible();
  await expect(page.locator('table.summary th')).toHaveText(['아이', '단계', '시도 수', '같이 세기 횟수', '평균 소요 시간(초)', '완료일', '부모 확인 기록']);
  const rows = page.locator('[data-testid="summary-row"]');
  await expect(rows).toHaveCount(4);
  const today = new Date().toLocaleDateString('en-CA'); // 기기 시간대의 YYYY-MM-DD
  const third = rows.nth(2).locator('td');
  await expect(third.nth(0)).toHaveText('시험아이');
  await expect(third.nth(2)).toHaveText('1'); // 시도 수
  await expect(third.nth(3)).toHaveText('0'); // 같이 세기
  await expect(third.nth(4)).toHaveText('6.0'); // 6000ms
  await expect(third.nth(5)).toHaveText(today);
  await expect(third.nth(6)).toContainText('iPad');
  await expect(rows.nth(0).locator('td').nth(6)).toHaveText('-'); // 확인이 필요 없는 단계
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'parent-view.png') });
  expect(errors).toEqual([]);
  await api.dispose();
});
