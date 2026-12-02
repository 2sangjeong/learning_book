import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type APIRequestContext, expect, type Page, test as base } from '@playwright/test';
import { makeQuickContent } from '../../scripts/make-quick-content.js';
import { loadContentFile } from '../../src/content/loader.js';
import { REAL_CONTENT } from '../fixtures/paths.js';
import { clientOf, dragTo, expectPieceAtLogic, pieceAt, slotXY, state, typePin } from './helpers.js';
import { type App, startApp } from './server.js';

// 8단계 활동의 실제 화면 시험(T12~). 시험마다 자기 서버를 띄운다. 내용은 실제 content/math.json에서
// 모든 단계의 숙달 횟수만 1로 낮춘 임시 파일이다(운영 내용은 건드리지 않는다). 포인터(마우스) 입력으로 푼다.
const PIN = '1234';
const COUNT = 'math.b1.s1';
const FILL = 'math.b1.s2';
const BUNDLE = 'math.b1.s3';

let quickFile = '';
let tmpDir = '';
base.beforeAll(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'mb-steps-'));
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

async function makeChild(api: APIRequestContext, interaction: 'drag' | 'tap'): Promise<string> {
  expect((await api.post('/api/pin/setup', { data: { pin: PIN } })).status()).toBe(201);
  const verify = await api.post('/api/pin/verify', { data: { pin: PIN } });
  expect(verify.status()).toBe(200);
  const { token } = await verify.json();
  const created = await api.post('/api/profiles', {
    headers: { 'x-parent-token': token },
    data: { name: '시험아이', icon: 'bear', defaults: { voice: false, interaction } },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).id;
}

const progressOf = async (api: APIRequestContext, id: string) =>
  (await (await api.get(`/api/profiles/${id}/progress`)).json()) as Record<string, { state: string; cleanKeys: string[] }>;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|Refused to apply a stylesheet/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

const ready = (page: Page) =>
  page.waitForFunction(() => '__mb' in window && (window as unknown as { __mb: { state(): unknown } }).__mb.state() !== null);

async function openStep(page: Page, origin: string, id: string, step = COUNT): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('debug', '1'));
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${origin}/#/step/${id}/${step}`);
  await expect(page.locator('[data-testid="stage-canvas"]')).toBeVisible();
  await ready(page);
}

/** 문제 종류는 난수로 정해지므로, 원하는 종류가 나올 때까지 "다른 문제"를 누른다. */
async function skipTo(page: Page, kind: 'count' | 'compare'): Promise<void> {
  for (let i = 0; i < 60 && (await state(page)).problem.kind !== kind; i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  expect((await state(page)).problem.kind).toBe(kind);
}

/** 줄 칸 i의 로직 좌표(row0..row9는 x = i, y = 0) */
const rowXY = (i: number) => ({ x: i, y: 0 });

/** 흩어진 낱개를 하나씩 줄에 놓는다. drag는 칸으로 끌고, tap은 누른다(칸은 앱이 정한다). 마지막 낱개는 놓은 뒤 ask가 되어 화면 배치가 바뀐다. */
async function placeAll(page: Page, mode: 'drag' | 'tap'): Promise<void> {
  const n = (await state(page)).problem.n as number;
  for (let i = 0; i < n; i++) {
    const piece = (await state(page)).pieces.find((p) => p.kind === 'unit' && !p.fixed && p.slot === null);
    if (piece === undefined) throw new Error('놓을 낱개가 없다');
    const from = (await pieceAt(page, piece.id)) as [number, number];
    if (mode === 'drag') {
      const to = rowXY(i);
      await dragTo(page, from, await clientOf(page, to.x, to.y));
    } else {
      await page.mouse.click(from[0], from[1]);
    }
    await expect.poll(async () => (await state(page)).pieces.find((p) => p.id === piece.id)?.slot).toBe('row' + i);
    if (i < n - 1) await expectPieceAtLogic(page, piece.id, rowXY(i).x, rowXY(i).y);
  }
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
}

const cardLabeled = (page: Page, label: number) => page.locator('[data-testid="cards"] .card').filter({ hasText: new RegExp(`^${label}$`) });

/** 더미를 누른다(더미의 첫 조각 위치). */
async function tapPile(page: Page, side: 'left' | 'right'): Promise<void> {
  const at = (await pieceAt(page, side === 'left' ? 'L0' : 'R0')) as [number, number];
  await page.mouse.click(at[0], at[1]);
}

const noWrongMark = async (page: Page) => expect((await page.locator('main').textContent()) ?? '').not.toMatch(/[✕✗✖×]|땡|틀렸/);
const outboxSize = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('outbox.v1') ?? '[]') as unknown[]).length);

test('math.b1.s1 세기 정답 경로(끌기): 7개 놓기 → ask → 정답 카드 → 깨끗한 풀이로 기록되고 단계 완료', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  const errors = watchErrors(page);
  await openStep(page, app.origin, id);
  await skipTo(page, 'count');
  const { problem } = await state(page);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('하나씩 세어 볼까?');
  await placeAll(page, 'drag');
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(3);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('모두 몇 개일까?');
  await cardLabeled(page, problem.n as number).click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 }); // 숙달 1회 → 완료 → 지도
  expect((await progressOf(api, id))[COUNT]).toEqual(expect.objectContaining({ state: 'complete', cleanKeys: [`count:${problem.n}`] }));
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s1 세기 오답 경로: 틀린 카드 → X 표시 없이 같이 세기 → 다시 고르기, 깨끗한 풀이로 세지 않는다', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  const errors = watchErrors(page);
  await openStep(page, app.origin, id);
  await skipTo(page, 'count');
  const { problem } = await state(page);
  await placeAll(page, 'drag');
  const labels = await page.locator('[data-testid="cards"] .card').allTextContents();
  const wrong = labels.find((l) => l !== String(problem.n)) as string;
  await page.locator('[data-testid="cards"] .card').filter({ hasText: new RegExp(`^${wrong}$`) }).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  await expect.poll(async () => (await state(page)).phase, { timeout: 15_000 }).toBe('ask'); // 하나씩 강조하며 센 뒤 다시 묻는다
  await cardLabeled(page, problem.n as number).click();
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0); // 문제 끝에 기록을 서버로 보냈다
  const progress = (await progressOf(api, id))[COUNT];
  expect(progress?.cleanKeys ?? []).toEqual([]);
  expect(progress?.state).not.toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s1 비교 오답 경로: 틀린 더미 → X 표시 없이 두 더미를 각각 하나부터 같이 세기 → 다시 누르기', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  const errors = watchErrors(page);
  await openStep(page, app.origin, id);
  await skipTo(page, 'compare');
  const { problem } = await state(page);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('어느 쪽이 더 많을까?');
  expect((await state(page)).pieces).toHaveLength((problem.left as number) + (problem.right as number));
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(0); // 더미를 눌러 답한다(카드 없음)
  const rightSide = (problem.left as number) > (problem.right as number) ? 'left' : 'right';
  await tapPile(page, rightSide === 'left' ? 'right' : 'left');
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  await expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toBe('ask');
  await tapPile(page, rightSide);
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0);
  const progress = (await progressOf(api, id))[COUNT];
  expect(progress?.cleanKeys ?? []).toEqual([]);
  expect(progress?.state).not.toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s1 비교 정답 경로: 더 많은 더미를 바로 누르면 깨끗한 풀이', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  const errors = watchErrors(page);
  await openStep(page, app.origin, id);
  await skipTo(page, 'compare');
  const { problem } = await state(page);
  await tapPile(page, (problem.left as number) > (problem.right as number) ? 'left' : 'right');
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  expect((await progressOf(api, id))[COUNT]?.cleanKeys).toEqual([`compare:${problem.left},${problem.right}`]);
  expect(errors).toEqual([]);
  await api.dispose();
});

/** 1단계를 깨끗하게 한 번 푼 기록을 서버에 보내 2단계를 연다(지도에서 눌러 들어가는 것과 같은 상태). */
async function unlockFill(api: APIRequestContext, id: string): Promise<void> {
  const ev = { eventId: 'e2e-unlock-s1', ts: new Date().toISOString(), device: 'other', stepId: COUNT, type: 'answer', value: 7, correct: true, helpShown: false, problemKey: 'count:7', msSinceProblemStart: 1000 };
  const res = await api.post(`/api/profiles/${id}/events`, { data: [ev] });
  expect(res.status()).toBe(200);
  expect((await progressOf(api, id))[FILL]?.state).toBe('open');
}

/** 10칸 틀의 빈 칸(a..9)에 낱개를 하나씩 끌어 채운다. 끝나면 ask. */
async function fillFrame(page: Page): Promise<void> {
  const a = (await state(page)).problem.a;
  for (let i = a; i < 10; i++) {
    const piece = (await state(page)).pieces.find((p) => p.kind === 'unit' && !p.fixed && p.slot === null);
    if (piece === undefined) throw new Error('놓을 낱개가 없다');
    const from = (await pieceAt(page, piece.id)) as [number, number];
    const to = slotXY(i);
    await dragTo(page, from, await clientOf(page, to.x, to.y));
    await expect.poll(async () => (await state(page)).pieces.find((p) => p.id === piece.id)?.slot).toBe('f' + i);
    if (i < 9) await expectPieceAtLogic(page, piece.id, to.x, to.y);
  }
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
}

test('math.b1.s2 10 만들기 정답 경로(끌기): 빈 칸을 낱개로 채우기 → ask → 정답 카드 → 깨끗한 풀이로 기록되고 단계 완료', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockFill(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, FILL);
  const a = (await state(page)).problem.a;
  await expect(page.locator('[data-testid="bubble"]')).toContainText('10칸을 채워 볼까?');
  expect((await state(page)).pieces.filter((p) => p.fixed)).toHaveLength(a);
  await fillFrame(page);
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(3);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('몇 개 더 필요할까?');
  await cardLabeled(page, 10 - a).click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  expect((await progressOf(api, id))[FILL]).toEqual(expect.objectContaining({ state: 'complete', cleanKeys: [`fill:${a}`] }));
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s2 10 만들기 오답 경로: 틀린 카드 → X 표시 없이 넣은 블록을 같이 세기 → 다시 고르기, 깨끗한 풀이로 세지 않는다', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockFill(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, FILL);
  const a = (await state(page)).problem.a;
  await fillFrame(page);
  const labels = await page.locator('[data-testid="cards"] .card').allTextContents();
  const wrong = labels.find((l) => l !== String(10 - a)) as string;
  await page.locator('[data-testid="cards"] .card').filter({ hasText: new RegExp(`^${wrong}$`) }).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  await expect.poll(async () => (await state(page)).phase, { timeout: 15_000 }).toBe('ask'); // 넣은 블록을 하나씩 강조하며 센 뒤 다시 묻는다
  await cardLabeled(page, 10 - a).click();
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0);
  const progress = (await progressOf(api, id))[FILL];
  expect(progress?.cleanKeys ?? []).toEqual([]);
  expect(progress?.state).not.toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

/** 앞 단계를 깨끗하게 한 번씩 푼 기록을 서버로 보내 3단계를 연다. */
async function unlockBundle(api: APIRequestContext, id: string): Promise<void> {
  const solve = (stepId: string, problemKey: string, value: number) => ({ eventId: 'e2e-unlock-' + stepId, ts: new Date().toISOString(), device: 'other', stepId, type: 'answer', value, correct: true, helpShown: false, problemKey, msSinceProblemStart: 1000 });
  const res = await api.post(`/api/profiles/${id}/events`, { data: [solve(COUNT, 'count:7', 7), solve(FILL, 'fill:3', 7)] });
  expect(res.status()).toBe(200);
  expect((await progressOf(api, id))[BUNDLE]?.state).toBe('open');
}

/** 낱개를 틀 빈 칸으로 하나씩 끌어 놓아 막대로 묶는다. 끝나면(남은 낱개 < 10) ask. */
async function bundleAll(page: Page): Promise<void> {
  for (let guard = 0; guard < 40 && (await state(page)).phase === 'manipulate'; guard++) {
    const s = await state(page);
    const used = new Set(s.pieces.filter((p) => p.slot !== null).map((p) => p.slot));
    const free = Array.from({ length: 10 }, (_, i) => i).find((i) => !used.has('f' + i)) as number;
    const piece = s.pieces.find((p) => p.kind === 'unit' && !p.fixed && p.slot === null);
    if (piece === undefined) throw new Error('놓을 낱개가 없다');
    await expectPieceAtLogic(page, piece.id, piece.home.x, piece.home.y); // 앞의 묶기·정렬 움직임이 끝난 뒤 잡는다
    const from = (await pieceAt(page, piece.id)) as [number, number];
    const to = slotXY(free);
    await dragTo(page, from, await clientOf(page, to.x, to.y));
    await expect.poll(async () => (await state(page)).pieces.find((p) => p.id === piece.id)?.slot ?? 'gone').not.toBeNull(); // 칸에 들어가거나(묶여서) 사라짐
  }
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
}

/** 막대·낱개 줄(0·1)에서 숫자 카드를 하나 고른다. */
const placeCard = (page: Page, row: 0 | 1, label: number) =>
  page.locator('[data-testid="cards"] .card-row').nth(row).locator('.card').filter({ hasText: new RegExp(`^${label}$`) });

async function solveBundle(page: Page, tens: number, ones: number): Promise<void> {
  await placeCard(page, 0, tens).click();
  await placeCard(page, 1, ones).click();
}

const bundleOf = async (page: Page) => (await state(page)).problem as unknown as { n: number; tens: number; ones: number; tensChoices: number[]; onesChoices: number[] };

test('math.b1.s3 묶기 정답 경로: 10개씩 묶기 → 막대·낱개 카드 → 깨끗한 풀이 → 설명 화면 → 이해했어요 → PIN → 지도에서 완료', async ({ page, playwright, app }, info) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockBundle(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, BUNDLE);
  const p = await bundleOf(page);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('묶어 볼까?');
  expect((await state(page)).pieces).toHaveLength(p.n);
  await bundleAll(page);
  const s = await state(page);
  expect(s.pieces.filter((x) => x.kind === 'rod')).toHaveLength(p.tens);
  expect(s.pieces.filter((x) => x.kind === 'unit')).toHaveLength(p.ones);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('막대가 몇 개, 낱개가 몇 개일까?');
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(6);
  await page.screenshot({ path: info.outputPath('bundle-ask.png') });
  await solveBundle(page, p.tens, p.ones);
  // 부모 확인이 필요한 단계: 한 번 깨끗하게 풀면 설명 화면으로 간다(지도로 가지 않는다)
  await expect(page.locator('[data-screen="step"][data-explain="true"]')).toBeVisible({ timeout: 20_000 });
  expect((await progressOf(api, id))[BUNDLE]).toEqual(expect.objectContaining({ state: 'awaitingConfirm', cleanKeys: [`bundle:${p.n}`] }));
  await page.locator('[data-testid="understood"]').click();
  await expect(page.locator('.pin-pad')).toBeVisible();
  await typePin(page, PIN);
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(`.dot[data-step="${BUNDLE}"]`)).toHaveAttribute('data-state', 'complete');
  expect((await progressOf(api, id))[BUNDLE]?.state).toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s3 설명 화면에서 PIN 패드를 닫으면 미완료(awaitingConfirm)로 남고, "다음에 다시"는 PIN 없이 지도로 간다', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockBundle(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, BUNDLE);
  const p = await bundleOf(page);
  await bundleAll(page);
  await solveBundle(page, p.tens, p.ones);
  await expect(page.locator('[data-screen="step"][data-explain="true"]')).toBeVisible({ timeout: 20_000 });
  await page.locator('[data-testid="understood"]').click();
  await expect(page.locator('.pin-pad')).toBeVisible();
  await page.locator('.pin-pad [data-key="close"]').click();
  await expect(page.locator('.pin-pad')).toHaveCount(0);
  await expect(page.locator('[data-screen="step"][data-explain="true"]')).toBeVisible(); // 그대로 머문다
  expect((await progressOf(api, id))[BUNDLE]?.state).toBe('awaitingConfirm');
  await page.locator('[data-testid="later"]').click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect(page.locator('.pin-pad')).toHaveCount(0);
  await expect(page.locator(`.dot[data-step="${BUNDLE}"]`)).not.toHaveAttribute('data-state', 'complete');
  expect((await progressOf(api, id))[BUNDLE]?.state).toBe('awaitingConfirm');
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s3 묶기 오답 경로: 막대·낱개를 바꿔 고르면 X 표시 없이 막대부터 같이 세기 → 다시 고르기, 깨끗한 풀이로 세지 않는다', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockBundle(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, BUNDLE);
  const p = await bundleOf(page);
  await bundleAll(page);
  const wrongTens = p.tensChoices.find((c) => c !== p.tens) as number;
  await solveBundle(page, wrongTens, p.ones);
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  await expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toBe('ask'); // 막대·낱개를 하나씩 강조하며 센 뒤 다시 묻는다
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(6);
  await solveBundle(page, p.tens, p.ones);
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0); // 문제 끝에 기록을 서버로 보냈다
  const progress = (await progressOf(api, id))[BUNDLE];
  expect(progress?.cleanKeys ?? []).toEqual([]);
  expect(progress?.state).not.toBe('complete');
  expect(progress?.state).not.toBe('awaitingConfirm');
  expect(errors).toEqual([]);
  await api.dispose();
});

test('tap 프로필: 1권 1단계를 블록 누르기로 끝내도 지도에서 1권 2단계는 잠겨 있다', async ({ page, playwright, app }, info) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'tap');
  const errors = watchErrors(page);
  await page.addInitScript(() => localStorage.setItem('debug', '1'));
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${app.origin}/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect(page.locator(`.dot[data-step="${COUNT}"]`)).toHaveAttribute('data-state', 'open');
  await expect(page.locator('.dot[data-step="math.b1.s2"]')).toHaveAttribute('data-state', 'locked');
  await page.locator('[data-testid="resume"]').click();
  await expect(page.locator('[data-screen="step"]')).toBeVisible();
  await ready(page);

  await skipTo(page, 'count');
  const { problem } = await state(page);
  await placeAll(page, 'tap');
  const slots = (await state(page)).pieces.map((p) => p.slot);
  expect(slots).toEqual(Array.from({ length: problem.n as number }, (_, i) => 'row' + i)); // 누른 순서대로 다음 빈 칸
  await page.screenshot({ path: info.outputPath('tap-count.png') });
  await cardLabeled(page, problem.n as number).click();
  await expect.poll(async () => (await progressOf(api, id))[COUNT]?.state, { timeout: 20_000 }).toBe('complete');
  await expect(page.locator('[data-screen="step"]')).toBeVisible(); // tap 프로필은 단계가 끝나도 지도로 쫓겨나지 않는다
  await page.locator('.back-button').click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect(page.locator(`.dot[data-step="${COUNT}"]`)).toHaveAttribute('data-state', 'complete');
  await expect(page.locator('.dot[data-step="math.b1.s2"]')).toHaveAttribute('data-state', 'locked');
  const prog = await progressOf(api, id);
  expect(prog['math.b1.s2']?.state).toBe('locked');
  expect(errors).toEqual([]);
  await api.dispose();
});
