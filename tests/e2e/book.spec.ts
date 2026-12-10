import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
  await expect(page.locator('[data-book="math.b3"]')).not.toContainText('곧 열려요'); // 3권은 이제 열린다(단계는 2권을 마쳐야 풀린다)
  await expect(page.locator('[data-book="math.b4"]')).not.toContainText('곧 열려요'); // 4권도 열린다(단계는 3권을 마쳐야 풀린다)
  await expect(page.locator('.soon')).toHaveCount(0); // 이제 "곧 열려요"인 책은 없다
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

// 지도 동그라미가 고를 수 있게 보인다(T35): 번호가 적힌 큰 원 + 단계 이름. 1권 완료 + 2권 일부 진행 상태로 세 화면 크기를 본다.
const T35_SHOTS = join(process.cwd(), '.e2e-shots', 't35');
const T35_SIZES = [
  { name: 'desktop-1180x820', width: 1180, height: 820 },
  { name: 'landscape-844x390', width: 844, height: 390 },
  { name: 'portrait-390x844', width: 390, height: 844 },
] as const;

test('지도 동그라미: 번호 1–5와 단계 이름이 보이고, 누르는 영역이 48 이상이며, 세 화면 크기에서 겹치거나 잘리지 않는다', async ({ page, playwright, app }) => {
  test.setTimeout(60_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await finishBook1(api);
  const solved = { eventId: 'seed-b2s1', ts: new Date().toISOString(), device: 'ipad', stepId: 'math.b2.s1', type: 'answer', value: 1, correct: true, helpShown: false, problemKey: 'kb2', msSinceProblemStart: 4000 };
  expect((await (await api.post(`/api/profiles/${id}/events`, { data: [solved] })).json()).accepted).toBe(1);
  const errors = watchErrors(page);
  const content = loadContentFile(REAL_CONTENT);
  mkdirSync(T35_SHOTS, { recursive: true });
  await page.setViewportSize({ width: T35_SIZES[0].width, height: T35_SIZES[0].height });
  await page.goto(`${app.origin}/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await page.locator('[data-testid="book-card-close"]').click();
  await expect(page.locator('[data-testid="pick-hint"]')).toHaveText('번호를 누르면 그 단계로 가요');
  for (const size of T35_SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    for (const book of content.books.filter((b) => b.available && b.steps.length > 0)) { // 지도에 그려지는 동그라미만(열리지 않은 책은 동그라미가 없다)
      const card = (await page.locator(`[data-book="${book.id}"]`).boundingBox()) as { x: number; y: number; width: number; height: number };
      const boxes: Array<{ x: number; y: number; width: number; height: number }> = [];
      for (const [i, step] of book.steps.entries()) {
        const dot = page.locator(`.dot[data-step="${step.id}"]`);
        await dot.scrollIntoViewIfNeeded();
        await expect(dot.locator('.dot-num')).toHaveText(String(i + 1));
        await expect(dot.locator('.dot-title')).toHaveText(step.title);
        await expect(dot).toHaveAttribute('aria-label', step.title);
        const hit = (await dot.boundingBox()) as { x: number; y: number; width: number; height: number };
        expect(hit.width, `${size.name} ${step.id} 너비`).toBeGreaterThanOrEqual(48);
        expect(hit.height, `${size.name} ${step.id} 높이`).toBeGreaterThanOrEqual(48);
        const num = (await dot.locator('.dot-num').boundingBox()) as { width: number; height: number };
        expect(num.width).toBeGreaterThanOrEqual(48);
        expect(num.height).toBeGreaterThanOrEqual(48);
        // 이름은 단추 안에 들어 있고 최대 2줄이다(더 길면 말줄임)
        const fit = await dot.locator('.dot-title').evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, lines: r.height / parseFloat(getComputedStyle(el).lineHeight) };
        });
        expect(fit.left, `${size.name} ${step.id} 이름 왼쪽 밖`).toBeGreaterThanOrEqual(hit.x - 0.5);
        expect(fit.right, `${size.name} ${step.id} 이름 오른쪽 밖`).toBeLessThanOrEqual(hit.x + hit.width + 0.5);
        expect(fit.lines).toBeLessThanOrEqual(2.05);
        boxes.push(hit);
      }
      for (const [i, b] of boxes.entries()) {
        for (const o of boxes.slice(i + 1)) {
          const apart = b.x + b.width <= o.x + 0.5 || o.x + o.width <= b.x + 0.5 || b.y + b.height <= o.y + 0.5 || o.y + o.height <= b.y + 0.5;
          expect(apart, `${size.name} ${book.id} 동그라미 겹침`).toBe(true);
        }
        expect(b.x, `${size.name} 카드 왼쪽 밖`).toBeGreaterThanOrEqual(card.x - 0.5);
        expect(b.x + b.width, `${size.name} 카드 오른쪽 밖`).toBeLessThanOrEqual(card.x + card.width + 0.5);
      }
    }
    if (size.height > 500) await expect(page.locator('[data-testid="resume"]')).toBeInViewport(); // 키가 충분하면 이어서 하기는 아래에 붙어 늘 보인다
    await page.evaluate(() => { const s = document.querySelector('[data-screen="map"]'); if (s) s.scrollTop = 0; });
    await page.screenshot({ path: join(T35_SHOTS, `${size.name}.png`) });
    await page.evaluate(() => { const s = document.querySelector('[data-screen="map"]'); if (s) s.scrollTop = s.scrollHeight; });
    await page.screenshot({ path: join(T35_SHOTS, `${size.name}-bottom.png`) });
  }
  // 상태: 끝냄=채움, 지금=open, 잠김=locked. 2권을 마치지 않았으니 3·4권 단계는 모두 잠겨 있다.
  await expect(page.locator('.dot[data-step="math.b1.s1"]')).toHaveClass(/filled/);
  await expect(page.locator('.dot[data-step="math.b2.s2"]')).toHaveAttribute('data-state', 'open');
  await expect(page.locator('.dot[data-step="math.b2.s3"]')).toHaveAttribute('data-state', 'locked');
  for (const s of ['s1', 's2', 's3', 's4']) await expect(page.locator(`.dot[data-step="math.b3.${s}"]`)).toHaveAttribute('data-state', 'locked');
  for (const s of ['s1', 's2', 's3', 's4', 's5']) await expect(page.locator(`.dot[data-step="math.b4.${s}"]`)).toHaveAttribute('data-state', 'locked');
  expect(errors).toEqual([]);
  await api.dispose();
});