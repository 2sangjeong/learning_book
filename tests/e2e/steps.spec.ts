import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type APIRequestContext, expect, type Page, test as base } from '@playwright/test';
import { makeQuickContent } from '../../scripts/make-quick-content.js';
import { loadContentFile } from '../../src/content/loader.js';
import { REAL_CONTENT } from '../fixtures/paths.js';
import { clientOf, dragTo, expectDropApplied, expectPieceAtLogic, meanRgb, pieceAt, pixelsAt, type Rgb, rgbDist, slotXY, state, typePin } from './helpers.js';
import { type ActivityDef, activities } from '../../src/logic/activities/index.js';
import { layout } from '../../src/logic/activities/placeValueBuild.js';
import type { ActivityType } from '../../src/logic/problem.js';
import { type App, startApp } from './server.js';

// 8단계 활동의 실제 화면 시험(T12~). 시험마다 자기 서버를 띄운다. 내용은 실제 content/math.json에서
// 모든 단계의 숙달 횟수만 1로 낮춘 임시 파일이다(운영 내용은 건드리지 않는다). 포인터(마우스) 입력으로 푼다.
const PIN = '1234';
const COUNT = 'math.b1.s1';
const FILL = 'math.b1.s2';
const BUNDLE = 'math.b1.s3';
const PLACE = 'math.b1.s4';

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

/** 시험 훅(window.__mb)을 켠다. 확인용 겹침 화면은 접어 둔다: 펼쳐 두면 오른쪽 아래의 버튼(50블록 장면 등)이 무대 위에 얹혀,
 * 그 자리에 놓인 낱개를 잡으려는 끌기가 버튼에 눌려 조용히 빗나간다(전체 실행에서만 가끔 실패하던 원인). */
const enableDebugHook = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem('debug', '1');
    localStorage.setItem('debug.collapsed.v1', '1');
  });

const ready = (page: Page) =>
  page.waitForFunction(() => '__mb' in window && (window as unknown as { __mb: { state(): unknown } }).__mb.state() !== null);

async function openStep(page: Page, origin: string, id: string, step = COUNT): Promise<void> {
  await enableDebugHook(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${origin}/#/step/${id}/${step}`);
  await expect(page.locator('[data-testid="stage-canvas"]')).toBeVisible();
  await ready(page);
}

/** 문제 종류는 난수로 정해지므로, 원하는 종류가 나올 때까지 "다른 문제"를 누른다. */
async function skipTo(page: Page, kind: 'count' | 'compare' | 'build' | 'picture'): Promise<void> {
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
  await expect(page.locator('[data-testid="bubble"]')).toContainText(`${a}개에서 몇 개를 더해야 10이 될까?`);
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
    await expectDropApplied(page, piece.id); // 칸에 들어가거나(묶여서) 사라질 때까지
  }
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
}

/** 두 줄 카드(막대·낱개, 또는 4권 5단계의 개씩·묶음)의 줄(0·1)에서 숫자 카드를 하나 고른다. */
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

/** 앞 단계를 깨끗하게 한 번씩 풀고(3단계는 부모 확인까지) 4단계를 연다. */
async function unlockPlace(api: APIRequestContext, id: string): Promise<void> {
  const solve = (stepId: string, problemKey: string, value: number) => ({ eventId: 'e2e-unlock-' + stepId, ts: new Date().toISOString(), device: 'other', stepId, type: 'answer', value, correct: true, helpShown: false, problemKey, msSinceProblemStart: 1000 });
  const res = await api.post(`/api/profiles/${id}/events`, { data: [solve(COUNT, 'count:7', 7), solve(FILL, 'fill:3', 7), solve(BUNDLE, 'bundle:23', 7)] });
  expect(res.status()).toBe(200);
  expect((await progressOf(api, id))[BUNDLE]?.state).toBe('awaitingConfirm');
  const verify = await api.post('/api/pin/verify', { data: { pin: PIN } });
  const { token } = await verify.json();
  expect((await api.post(`/api/profiles/${id}/steps/${BUNDLE}/confirm`, { headers: { 'x-parent-token': token } })).status()).toBe(200);
  expect((await progressOf(api, id))[PLACE]?.state).toBe('open');
}

/** 공급대의 막대 또는 낱개를 하나 집어 매트 칸(로직 좌표)으로 끌어 놓는다. 놓인 조각의 id를 돌려준다. */
async function putOnMat(page: Page, kind: 'rod' | 'unit', to: { x: number; y: number }): Promise<string> {
  const piece = (await state(page)).pieces.find((p) => p.kind === kind && p.slot === null && !p.fixed);
  if (piece === undefined) throw new Error('공급대에 조각이 없다: ' + kind);
  await expectPieceAtLogic(page, piece.id, piece.home.x, piece.home.y); // 앞의 움직임이 끝난 뒤 잡는다
  const from = (await pieceAt(page, piece.id)) as [number, number];
  await dragTo(page, from, await clientOf(page, to.x, to.y));
  await expect.poll(async () => (await state(page)).pieces.find((p) => p.id === piece.id)?.slot ?? null).not.toBeNull();
  return piece.id;
}

/** 막대 rods개·낱개 ones개를 매트의 앞 칸부터 차례로 놓는다. */
async function buildOnMat(page: Page, rods: number, ones: number, from = { rods: 0, ones: 0 }): Promise<void> {
  for (let i = from.rods; i < rods; i++) await putOnMat(page, 'rod', layout.rodCenter(i));
  for (let i = from.ones; i < ones; i++) await putOnMat(page, 'unit', layout.unitCenter(i));
}

const placeOf = async (page: Page) => (await state(page)).problem as unknown as { n: number };
const submitButton = (page: Page) => page.locator('[data-testid="submit"]');

test('math.b1.s4 만들기 정답 경로: 막대와 낱개를 끌어 놓고 다 했어요 → 깨끗한 풀이로 기록되고 단계 완료', async ({ page, playwright, app }, info) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockPlace(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, PLACE);
  await skipTo(page, 'build');
  const { n } = await placeOf(page);
  await expect(page.locator('[data-testid="bubble"]')).toContainText(`막대와 낱개로 ${n}개를 만들어 볼까?`);
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(0); // 만들기는 카드로 묻지 않는다
  await expect(submitButton(page)).toBeVisible();
  await buildOnMat(page, Math.floor(n / 10), n % 10);
  const s = await state(page);
  expect(s.pieces.filter((p) => p.kind === 'rod' && p.slot !== null)).toHaveLength(Math.floor(n / 10));
  expect(s.pieces.filter((p) => p.kind === 'unit' && p.slot !== null)).toHaveLength(n % 10);
  expect(s.pieces.filter((p) => p.slot === null)).toHaveLength(2); // 공급대는 늘 하나씩
  await page.screenshot({ path: info.outputPath('place-build.png') });
  await submitButton(page).click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  expect((await progressOf(api, id))[PLACE]).toEqual(expect.objectContaining({ state: 'complete', cleanKeys: [`build:${n}`] }));
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s4 만들기: 매트 밖에 놓으면 공급대로 돌아가 조각이 사라지고, 칸 밖·종류가 다른 칸에 놓은 공급대 조각은 제자리', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockPlace(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, PLACE);
  await skipTo(page, 'build');
  const placedId = await putOnMat(page, 'unit', layout.unitCenter(0));
  expect((await state(page)).pieces.filter((p) => p.kind === 'unit')).toHaveLength(2); // 놓은 것 + 새 공급대 낱개
  const outside = { x: 12, y: 0 }; // 칸이 없는 바깥
  const from = (await pieceAt(page, placedId)) as [number, number];
  await dragTo(page, from, await clientOf(page, outside.x, outside.y));
  await expect.poll(async () => (await state(page)).pieces.some((p) => p.id === placedId)).toBe(false);
  await expect.poll(async () => (await pieceAt(page, placedId))).toBeNull(); // 화면에서도 돌아가 사라진다
  const s = await state(page);
  expect(s.pieces.filter((p) => p.kind === 'unit')).toHaveLength(1);
  expect(s.pieces.filter((p) => p.kind === 'unit')[0]?.slot).toBeNull();
  // 막대를 낱개 칸에 놓으면 받아주지 않는다
  const rod = s.pieces.find((p) => p.kind === 'rod') as { id: string; home: { x: number; y: number } };
  await expectPieceAtLogic(page, rod.id, rod.home.x, rod.home.y);
  await dragTo(page, (await pieceAt(page, rod.id)) as [number, number], await clientOf(page, layout.unitCenter(2).x, layout.unitCenter(2).y));
  await expect.poll(async () => (await state(page)).pieces.find((p) => p.id === rod.id)?.slot).toBeNull();
  await expectPieceAtLogic(page, rod.id, rod.home.x, rod.home.y);
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s4 만들기: 합은 맞고 낱개가 10개 이상이면 틀림 없이 막대로 바꿔 주고, 그대로 다시 다 했어요를 누르면 깨끗한 정답', async ({ page, playwright, app }) => {
  test.setTimeout(150_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockPlace(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, PLACE);
  await skipTo(page, 'build');
  const { n } = await placeOf(page);
  const rods = Math.floor(n / 10);
  const ones = n % 10;
  await buildOnMat(page, rods - 1, ones + 10); // 막대 하나를 낱개 10개로 놓았다
  await submitButton(page).click();
  await expect(page.locator('[data-testid="bubble"]')).toContainText('낱개가 10개가 되면 막대로 바꿔 볼까?');
  await noWrongMark(page);
  await expect.poll(async () => (await state(page)).pieces.filter((p) => p.kind === 'rod' && p.slot !== null).length).toBe(rods);
  const s = await state(page);
  expect(s.phase).toBe('manipulate');
  expect(s.pieces.filter((p) => p.kind === 'unit' && p.slot !== null)).toHaveLength(ones);
  await expect(submitButton(page)).toBeVisible();
  await expect.poll(() => outboxSize(page)).toBe(0); // 판정이 아니므로 답으로 기록하지 않는다(문제 시작 기록은 이미 보냈다)
  expect((await progressOf(api, id))[PLACE]?.cleanKeys ?? []).toEqual([]);
  await expect(async () => {
    // 막대로 바뀌는 움직임이 끝난 뒤 누른다
    const p = await state(page);
    expect(p.pieces.filter((x) => x.kind === 'rod' && x.slot !== null && x.fixed).length).toBe(1);
  }).toPass();
  await submitButton(page).click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  expect((await progressOf(api, id))[PLACE]).toEqual(expect.objectContaining({ state: 'complete', cleanKeys: [`build:${n}`] }));
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s4 만들기 오답 경로: 하나 모자라게 만들면 X 표시 없이 놓인 것을 같이 센 뒤 목표를 다시 말하고, 고쳐서 내도 깨끗한 풀이로 세지 않는다', async ({ page, playwright, app }) => {
  test.setTimeout(150_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockPlace(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, PLACE);
  // n = 10이면 "하나 모자라게"가 빈 매트가 되고, 센 조각이 없는 도움은 순식간에 끝나 'helping'을 볼 수 없다: 다른 수를 뽑는다.
  let n = 10;
  for (let i = 0; i < 30 && n === 10; i++) {
    await skipTo(page, 'build');
    n = (await placeOf(page)).n;
    if (n === 10) await page.locator('[data-testid="skip"]').click();
  }
  expect(n).not.toBe(10);
  const rods = Math.floor(n / 10);
  const ones = n % 10;
  const missingUnit = ones > 0; // 낱개가 없는 수(10·20·30)는 막대를 하나 덜 놓는다
  await buildOnMat(page, missingUnit ? rods : rods - 1, missingUnit ? ones - 1 : 0);
  await submitButton(page).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  await expect(submitButton(page)).toBeHidden();
  await expect.poll(async () => (await state(page)).phase, { timeout: 25_000 }).toBe('manipulate'); // 하나씩 강조하며 센 뒤 돌아온다
  await expect(page.locator('[data-testid="bubble"]')).toContainText(`막대와 낱개로 ${n}개를 만들어 볼까?`);
  await expect(submitButton(page)).toBeVisible();
  if (missingUnit) await buildOnMat(page, rods, ones, { rods, ones: ones - 1 });
  else await buildOnMat(page, rods, 0, { rods: rods - 1, ones: 0 });
  await submitButton(page).click();
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0);
  const progress = (await progressOf(api, id))[PLACE];
  expect(progress?.cleanKeys ?? []).toEqual([]);
  expect(progress?.state).not.toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

const dotsOf = (page: Page) => page.locator('[data-testid="picture"] g[data-piece]');

test('math.b1.s4 그림 정답 경로: 평평한 막대·점 그림을 보고 숫자 카드를 고르면 깨끗한 풀이', async ({ page, playwright, app }, info) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockPlace(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, PLACE);
  await skipTo(page, 'picture');
  const { n } = await placeOf(page);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('그림에는 몇 개가 있을까?');
  await expect(dotsOf(page)).toHaveCount(Math.floor(n / 10) + (n % 10));
  await expect(page.locator('[data-testid="picture"] rect')).toHaveCount(Math.floor(n / 10)); // 막대 모양
  await expect(page.locator('[data-testid="picture"] circle')).toHaveCount(n % 10); // 점
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(3);
  await expect(submitButton(page)).toBeHidden();
  await page.screenshot({ path: info.outputPath('place-picture.png') });
  await cardLabeled(page, n).click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  expect((await progressOf(api, id))[PLACE]).toEqual(expect.objectContaining({ state: 'complete', cleanKeys: [`picture:${n}`] }));
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b1.s4 그림 오답 경로: 틀린 카드 → X 표시 없이 그림을 하나씩 강조하며 같이 세기 → 다시 고르기, 깨끗한 풀이로 세지 않는다', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockPlace(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, PLACE);
  await skipTo(page, 'picture');
  const { n } = await placeOf(page);
  const labels = await page.locator('[data-testid="cards"] .card').allTextContents();
  const wrong = labels.find((l) => l !== String(n)) as string;
  await page.locator('[data-testid="cards"] .card').filter({ hasText: new RegExp(`^${wrong}$`) }).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  await expect(dotsOf(page)).toHaveCount(Math.floor(n / 10) + (n % 10)); // 그림은 그대로
  await expect.poll(async () => (await state(page)).phase, { timeout: 25_000 }).toBe('ask');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('모두 몇 개일까?');
  await cardLabeled(page, n).click();
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0);
  const progress = (await progressOf(api, id))[PLACE];
  expect(progress?.cleanKeys ?? []).toEqual([]);
  expect(progress?.state).not.toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

test('tap 프로필: 1권 1단계를 블록 누르기로 끝내도 지도에서 1권 2단계는 잠겨 있다', async ({ page, playwright, app }, info) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'tap');
  const errors = watchErrors(page);
  await enableDebugHook(page);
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

const COMBINE = 'math.b2.s1';

/** 1권을 모두 깨끗하게 한 번씩 풀고(3단계는 부모 확인까지) 2권 1단계를 연다. */
async function unlockCombine(api: APIRequestContext, id: string): Promise<void> {
  await unlockPlace(api, id);
  const ev = { eventId: 'e2e-unlock-' + PLACE, ts: new Date().toISOString(), device: 'other', stepId: PLACE, type: 'answer', value: 23, correct: true, helpShown: false, problemKey: 'picture:23', msSinceProblemStart: 1000 };
  expect((await api.post(`/api/profiles/${id}/events`, { data: [ev] })).status()).toBe(200);
  expect((await progressOf(api, id))[COMBINE]?.state).toBe('open');
}

/** b 더미(l0, l1 …)에서 낱개 하나를 집어 아직 빈 낱개 칸(o0..o9) 하나로 끈다. */
async function dragNextLooseToOnes(page: Page): Promise<{ id: string; slot: string }> {
  const s = await state(page);
  const used = new Set(s.pieces.filter((p) => p.slot !== null).map((p) => p.slot));
  const slot = Array.from({ length: 10 }, (_, i) => 'o' + i).find((x) => !used.has(x)) as string;
  const piece = s.pieces.find((p) => p.kind === 'unit' && !p.fixed && p.slot === null);
  if (piece === undefined) throw new Error('끌 낱개가 없다');
  await expectPieceAtLogic(page, piece.id, piece.home.x, piece.home.y);
  const at = { x: 4 + (Number(slot.slice(1)) % 5), y: 4 + Math.floor(Number(slot.slice(1)) / 5) };
  await dragTo(page, (await pieceAt(page, piece.id)) as [number, number], await clientOf(page, at.x, at.y));
  await expect.poll(async () => (await state(page)).pieces.find((p) => p.id === piece.id)?.slot).toBe(slot);
  return { id: piece.id, slot };
}

test('math.b2.s1 모으기 정답 경로: b를 하나씩 놓기 → ask → 정답 카드 → 깨끗한 풀이로 기록되고 단계 완료', async ({ page, playwright, app }, info) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockCombine(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, COMBINE);
  const { problem } = await state(page);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('합쳐 볼까?');
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(0);
  for (let i = 0; i < problem.b; i++) {
    await dragNextLooseToOnes(page);
    if (i < problem.b - 1) await expect(page.locator('[data-testid="bubble"]')).not.toContainText('모두 몇 개일까?');
  }
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(3);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('모두 몇 개일까?');
  await page.screenshot({ path: info.outputPath('combine-ask.png') });
  await cardLabeled(page, problem.sum).click();
  await expect(page.locator('[data-testid="bubble"]')).toContainText(`${problem.a} + ${problem.b} = ${problem.sum}`);
  await expect.poll(async () => (await progressOf(api, id))[COMBINE]?.state, { timeout: 20_000 }).toBe('complete');
  expect((await progressOf(api, id))[COMBINE]?.cleanKeys).toEqual([`add:${problem.a}+${problem.b}`]);
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b2.s1 모으기 오답 경로: 틀린 카드 → X 표시 없이 같이 세기 → 다시 고르기, 깨끗한 풀이로 세지 않는다', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockCombine(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, COMBINE);
  const { problem } = await state(page);
  for (let i = 0; i < problem.b; i++) await dragNextLooseToOnes(page);
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
  const labels = await page.locator('[data-testid="cards"] .card').allTextContents();
  const wrong = labels.find((l) => l !== String(problem.sum)) as string;
  await page.locator('[data-testid="cards"] .card').filter({ hasText: new RegExp(`^${wrong}$`) }).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  await expect.poll(async () => (await state(page)).phase, { timeout: 25_000 }).toBe('ask');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('모두 몇 개일까?');
  await cardLabeled(page, problem.sum).click();
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0);
  const progress = (await progressOf(api, id))[COMBINE];
  expect(progress?.cleanKeys ?? []).toEqual([]);
  expect(progress?.state).not.toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

const CROSS = 'math.b2.s3';

/** 2권 1·2단계까지 깨끗하게 한 번씩 풀어(1권 포함) 2권 3단계를 연다. */
async function unlockCross(api: APIRequestContext, id: string): Promise<void> {
  await unlockCombine(api, id);
  const solve = (stepId: string, problemKey: string, value: number) => ({ eventId: 'e2e-unlock-' + stepId, ts: new Date().toISOString(), device: 'other', stepId, type: 'answer', value, correct: true, helpShown: false, problemKey, msSinceProblemStart: 1000 });
  const res = await api.post(`/api/profiles/${id}/events`, { data: [solve(COMBINE, 'add:11+3', 14), solve('math.b2.s2', 'add:8+5', 13)] });
  expect(res.status()).toBe(200);
  expect((await progressOf(api, id))[CROSS]?.state).toBe('open');
}

/** b 더미의 낱개를 틀 빈 칸으로 하나씩 끌어 놓는다(10이 차면 막대로 묶이고 틀이 빈다). 끝나면 ask. */
async function crossAll(page: Page): Promise<void> {
  for (let guard = 0; guard < 20 && (await state(page)).phase === 'manipulate'; guard++) {
    const s = await state(page);
    const used = new Set(s.pieces.filter((p) => p.slot !== null).map((p) => p.slot));
    const free = Array.from({ length: 10 }, (_, i) => i).find((i) => !used.has('f' + i)) as number;
    const piece = s.pieces.find((p) => p.kind === 'unit' && !p.fixed && p.slot === null);
    if (piece === undefined) throw new Error('놓을 낱개가 없다');
    await expectPieceAtLogic(page, piece.id, piece.home.x, piece.home.y); // 앞의 묶기 움직임이 끝난 뒤 잡는다
    const to = slotXY(free);
    await dragTo(page, (await pieceAt(page, piece.id)) as [number, number], await clientOf(page, to.x, to.y));
    await expectDropApplied(page, piece.id); // 칸에 들어가거나(묶여서) 사라질 때까지
  }
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
}

const crossOf = async (page: Page) => (await state(page)).problem as unknown as { a: number; b: number; sum: number; tensChoices: number[]; onesChoices: number[] };

test('math.b2.s3 10 넘어가기 정답 경로: 틀에 이어 놓아 막대로 묶기 → 막대·낱개 카드 → 깨끗한 풀이 → 설명 화면 → 이해했어요 → PIN → 지도에서 완료', async ({ page, playwright, app }, info) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockCross(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, CROSS);
  const p = await crossOf(page);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('합쳐 볼까?');
  const start = (await state(page)).pieces;
  expect(start.filter((x) => x.kind === 'rod')).toHaveLength(Math.floor(p.a / 10));
  expect(start.filter((x) => x.fixed && x.kind === 'unit')).toHaveLength(p.a % 10);
  expect(start.filter((x) => !x.fixed)).toHaveLength(p.b);
  await crossAll(page);
  const s = await state(page);
  expect(s.pieces.filter((x) => x.kind === 'rod')).toHaveLength(Math.floor(p.sum / 10));
  expect(s.pieces.filter((x) => x.kind === 'unit')).toHaveLength(p.sum % 10);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('막대가 몇 개, 낱개가 몇 개일까?');
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(6);
  await page.screenshot({ path: info.outputPath('cross-ask.png') });
  await solveBundle(page, Math.floor(p.sum / 10), p.sum % 10);
  await expect(page.locator('[data-screen="step"][data-explain="true"]')).toBeVisible({ timeout: 20_000 });
  expect((await progressOf(api, id))[CROSS]).toEqual(expect.objectContaining({ state: 'awaitingConfirm', cleanKeys: [`add:${p.a}+${p.b}`] }));
  await page.locator('[data-testid="understood"]').click();
  await expect(page.locator('.pin-pad')).toBeVisible();
  await typePin(page, PIN);
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(`.dot[data-step="${CROSS}"]`)).toHaveAttribute('data-state', 'complete');
  expect((await progressOf(api, id))[CROSS]?.state).toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b2.s3 설명 화면에서 PIN 패드를 닫으면 미완료(awaitingConfirm)로 남는다', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockCross(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, CROSS);
  const p = await crossOf(page);
  await crossAll(page);
  await solveBundle(page, Math.floor(p.sum / 10), p.sum % 10);
  await expect(page.locator('[data-screen="step"][data-explain="true"]')).toBeVisible({ timeout: 20_000 });
  await page.locator('[data-testid="understood"]').click();
  await expect(page.locator('.pin-pad')).toBeVisible();
  await page.locator('.pin-pad [data-key="close"]').click();
  await expect(page.locator('.pin-pad')).toHaveCount(0);
  await expect(page.locator('[data-screen="step"][data-explain="true"]')).toBeVisible();
  expect((await progressOf(api, id))[CROSS]?.state).toBe('awaitingConfirm');
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b2.s3 10 넘어가기 오답 경로: 막대를 바꿔 고르면 X 표시 없이 막대부터 같이 세기 → 다시 고르기, 깨끗한 풀이로 세지 않는다', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockCross(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, CROSS);
  const p = await crossOf(page);
  const tens = Math.floor(p.sum / 10);
  await crossAll(page);
  await solveBundle(page, p.tensChoices.find((c) => c !== tens) as number, p.sum % 10);
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  await expect.poll(async () => (await state(page)).phase, { timeout: 25_000 }).toBe('ask'); // 막대·낱개를 하나씩 강조하며 센 뒤 다시 묻는다
  await solveBundle(page, tens, p.sum % 10);
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0);
  const progress = (await progressOf(api, id))[CROSS];
  expect(progress?.cleanKeys ?? []).toEqual([]);
  expect(progress?.state).not.toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

/** b 낱개를 하나씩 틀에 놓다가 막대로 묶이는 순간(또는 ask)에서 멈춘다. 묶은 뒤 낱개가 남는 문제만 시험하려고, 정확히 10이 되는 문제(바로 ask)는 새로 받는다. */
async function crossUntilBundled(page: Page, origin: string, id: string): Promise<void> {
  await openStep(page, origin, id, CROSS);
  for (let tries = 0; tries < 40; tries++) {
    const p = await crossOf(page);
    if (p.a % 10 + p.b === 10) {
      // 묶으면서 다 놓이는 문제: keepGoing이 없다. "다른 문제"로 넘긴다.
      const before = (await state(page)).problem;
      await page.locator('[data-testid="skip"]').click();
      await expect.poll(async () => JSON.stringify((await state(page)).problem) !== JSON.stringify(before)).toBe(true);
      continue;
    }
    const rods = Math.floor(p.a / 10);
    for (let guard = 0; guard < 20 && (await state(page)).pieces.filter((x) => x.kind === 'rod').length === rods; guard++) {
      const s = await state(page);
      const used = new Set(s.pieces.filter((x) => x.slot !== null).map((x) => x.slot));
      const free = Array.from({ length: 10 }, (_, i) => i).find((i) => !used.has('f' + i)) as number;
      const piece = s.pieces.find((x) => x.kind === 'unit' && !x.fixed && x.slot === null) as { id: string; home: { x: number; y: number } };
      await expectPieceAtLogic(page, piece.id, piece.home.x, piece.home.y);
      const to = slotXY(free);
      await dragTo(page, (await pieceAt(page, piece.id)) as [number, number], await clientOf(page, to.x, to.y));
      await expectDropApplied(page, piece.id);
    }
    return;
  }
  throw new Error('묶은 뒤 낱개가 남는 문제를 받지 못했다');
}

test('math.b2.s3 묶은 뒤 안내(bug31): 남은 낱개를 옮기라는 말이 나오고, 직접 옮기면 질문이 나온다', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockCross(api, id);
  const errors = watchErrors(page);
  await crossUntilBundled(page, app.origin, id);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('남은 것도 옮겨 볼까?');
  expect((await state(page)).phase).toBe('manipulate');
  await crossAll(page);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('막대가 몇 개, 낱개가 몇 개일까?');
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(6);
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b2.s3 묶은 뒤 아무것도 안 하면 약 8초 뒤 남은 낱개가 저절로 옮겨지고 질문이 나온다', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockCross(api, id);
  const errors = watchErrors(page);
  await crossUntilBundled(page, app.origin, id);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('남은 것도 옮겨 볼까?');
  await expect.poll(async () => (await state(page)).phase, { timeout: 30_000 }).toBe('ask');
  const s = await state(page);
  expect(s.pieces.filter((x) => x.kind === 'unit' && !x.fixed).every((x) => x.slot !== null)).toBe(true);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('막대가 몇 개, 낱개가 몇 개일까?');
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(6);
  expect(errors).toEqual([]);
  await api.dispose();
});

const EQ = 'math.b2.s4';

/** 2권 3단계까지 깨끗하게 한 번씩 풀고(3단계는 부모 확인까지) 2권 4단계를 연다. */
async function unlockEquation(api: APIRequestContext, id: string): Promise<void> {
  await unlockCross(api, id);
  const ev = { eventId: 'e2e-unlock-' + CROSS, ts: new Date().toISOString(), device: 'other', stepId: CROSS, type: 'answer', value: { tens: 2, ones: 5 }, correct: true, helpShown: false, problemKey: 'add:17+8', msSinceProblemStart: 1000 };
  expect((await api.post(`/api/profiles/${id}/events`, { data: [ev] })).status()).toBe(200);
  expect((await progressOf(api, id))[CROSS]?.state).toBe('awaitingConfirm');
  const { token } = await (await api.post('/api/pin/verify', { data: { pin: PIN } })).json();
  expect((await api.post(`/api/profiles/${id}/steps/${CROSS}/confirm`, { headers: { 'x-parent-token': token } })).status()).toBe(200);
  expect((await progressOf(api, id))[EQ]?.state).toBe('open');
}

const equationOf = async (page: Page) => (await state(page)).problem as unknown as { a: number; b: number; sum: number; eqChoices: Array<{ a: number; b: number }> };
const eqCard = (page: Page, a: number, b: number) => page.locator('[data-testid="cards"] .card').filter({ hasText: new RegExp(`^${a} \\+ ${b}$`) });
const pictureText = (page: Page, id: string) => page.locator(`[data-testid="picture-text-${id}"]`);
const bubble = (page: Page) => page.locator('[data-testid="bubble"]');

test('math.b2.s4 그림 → 식 정답 경로: 그림 확인 → 식 카드 → 합 카드 → 깨끗한 풀이로 기록되고 단계 완료', async ({ page, playwright, app }, info) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockEquation(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, EQ);
  const p = await equationOf(page);
  await expect(page.locator('[data-testid="picture"]')).toBeVisible();
  await expect(page.locator('[data-testid="picture"] rect')).toHaveCount(Math.floor(p.a / 10)); // 왼쪽 막대(칸은 path라 rect는 막대뿐)
  await expect(page.locator('[data-testid="picture"] circle')).toHaveCount((p.a % 10) + p.b); // 왼쪽 낱개 + 오른쪽 b개
  await expect(bubble(page)).toContainText('어떤 식일까?');
  // 그림이 식 모양이다: [앞 칸] + [뒤 칸] = [?]가 첫 화면부터 그림 안에 있고, 숫자는 아직 없다
  await expect(page.locator('[data-testid^="picture-box-"]')).toHaveCount(3);
  await expect(pictureText(page, 'plus')).toHaveText('+');
  await expect(pictureText(page, 'equals')).toHaveText('=');
  await expect(pictureText(page, 'answer')).toHaveText('?');
  await expect(pictureText(page, 'a')).toHaveCount(0);
  await expect(pictureText(page, 'b')).toHaveCount(0);
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(3);
  await expect(eqCard(page, p.a, p.b)).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('equation-ask-equation.png') });
  await eqCard(page, p.a, p.b).click();
  await expect(bubble(page)).toContainText('모두 몇 개일까?');
  await expect(pictureText(page, 'a')).toHaveText(String(p.a)); // 식을 맞히면 칸 아래에 앞 수·뒤 수
  await expect(pictureText(page, 'b')).toHaveText(String(p.b));
  await expect(pictureText(page, 'answer')).toHaveText('?');
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(3);
  await expect(page.locator('[data-testid="cards"] .card').filter({ hasText: /\+/ })).toHaveCount(0); // 이제는 숫자 카드
  await page.screenshot({ path: info.outputPath('equation-ask-sum.png') });
  await cardLabeled(page, p.sum).click();
  await expect(pictureText(page, 'answer')).toHaveText(String(p.sum)); // 합을 맞히면 ? 자리에 합
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  expect((await progressOf(api, id))[EQ]).toEqual(expect.objectContaining({ state: 'complete', cleanKeys: [`equation:${p.a}+${p.b}`] }));
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b2.s4 그림 → 식 배치: 가로·세로 화면 모두 [앞 칸] + [뒤 칸] = [?]가 한 줄이고, 막대–낱개는 칸 사이보다 가깝다', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockEquation(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, EQ);
  // 앞 수가 막대와 낱개를 모두 가진 문제(11..22, 일의 자리 ≠ 0)가 나올 때까지 "다른 문제"를 눌러 간격 비교가 늘 실행되게 한다
  for (let i = 0; i < 60; i++) {
    const q = await equationOf(page);
    if (q.a >= 11 && q.a % 10 !== 0) break;
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  const shown = await equationOf(page);
  expect(shown.a).toBeGreaterThanOrEqual(11);
  expect(shown.a % 10).not.toBe(0);
  for (const vp of [{ width: 1180, height: 820 }, { width: 820, height: 1180 }]) {
    await page.setViewportSize(vp);
    const box = async (tid: string) => (await page.locator(`[data-testid="${tid}"]`).boundingBox()) as { x: number; y: number; width: number; height: number };
    const [a, b, sum, plus, equals] = [await box('picture-box-a'), await box('picture-box-b'), await box('picture-box-sum'), await box('picture-text-plus'), await box('picture-text-equals')];
    expect(a.y).toBeCloseTo(b.y, 0); // 한 줄
    expect(b.y).toBeCloseTo(sum.y, 0);
    expect(a.x + a.width).toBeLessThan(plus.x);
    expect(plus.x + plus.width).toBeLessThan(b.x);
    expect(b.x + b.width).toBeLessThan(equals.x);
    expect(equals.x + equals.width).toBeLessThan(sum.x);
    expect(sum.x + sum.width).toBeLessThanOrEqual(vp.width);
    expect(a.x).toBeGreaterThanOrEqual(0);
    const gapBetweenBoxes = b.x - (a.x + a.width);
    // 막대(rect)와 같은 칸 낱개(circle) 사이: 막대가 있으면 칸 사이 간격의 절반보다 가깝다
    const rods = await page.locator('[data-testid="picture"] rect').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
    const ones = await page.locator('[data-piece^="au"] circle').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
    expect(rods.length).toBeGreaterThan(0);
    expect(ones.length).toBeGreaterThan(0);
    expect(Math.min(...ones) - Math.max(...rods)).toBeLessThan(gapBetweenBoxes / 2);
    await expect(page.locator('[data-testid="picture-text-plus"]')).toBeVisible();
  }
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b2.s4 그림 → 식 오답 경로: 틀린 식은 왼쪽 그림 뒤 오른쪽을 하나부터, 틀린 합은 두 그림 전체를 같이 센 뒤 다시 고른다(X 표시 없음, 깨끗한 풀이 아님)', async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockEquation(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, EQ);
  const p = await equationOf(page);
  const badEq = p.eqChoices.find((e) => e.a !== p.a || e.b !== p.b) as { a: number; b: number };
  await eqCard(page, badEq.a, badEq.b).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(bubble(page)).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  // 세는 칸의 테두리가 강조된다: 앞 칸 → 뒤 칸 순서, ? 칸은 세지 않는다
  const boxActive = (box: string) => page.locator(`[data-testid="picture-box-${box}"][stroke-width="0.3"]`);
  const boxPlain = (box: string) => page.locator(`[data-testid="picture-box-${box}"][stroke-width="0.1"]`);
  await expect(boxActive('a')).toHaveCount(1, { timeout: 15_000 });
  await expect(boxPlain('b')).toHaveCount(1);
  await expect(boxActive('b')).toHaveCount(1, { timeout: 25_000 });
  await expect(boxPlain('a')).toHaveCount(1);
  await expect(boxActive('sum')).toHaveCount(0);
  await expect.poll(async () => (await state(page)).phase, { timeout: 25_000 }).toBe('ask'); // 그림을 하나씩 강조하며 센 뒤 식을 다시 묻는다
  await expect(bubble(page)).toContainText('어떤 식일까?');
  await expect(eqCard(page, p.a, p.b)).toHaveCount(1);
  await eqCard(page, p.a, p.b).click();
  await expect(bubble(page)).toContainText('모두 몇 개일까?');
  const wrongSum = (await page.locator('[data-testid="cards"] .card').allTextContents()).find((l) => l !== String(p.sum)) as string;
  await page.locator('[data-testid="cards"] .card').filter({ hasText: new RegExp(`^${wrongSum}$`) }).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(bubble(page)).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  await expect.poll(async () => (await state(page)).phase, { timeout: 25_000 }).toBe('ask');
  await expect(bubble(page)).toContainText('모두 몇 개일까?');
  await cardLabeled(page, p.sum).click();
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0);
  const progress = (await progressOf(api, id))[EQ];
  expect(progress?.cleanKeys ?? []).toEqual([]);
  expect(progress?.state).not.toBe('complete');
  expect(errors).toEqual([]);
  await api.dispose();
});

/** 지금 단계의 문제를 로직 규칙대로 정답으로 푼다(끌기·답은 확인용 훅으로 보낸다). 풀이가 끝나면(result가 생기거나 화면을 벗어나면) 멈춘다. */
async function solveCurrent(page: Page, activity: ActivityType): Promise<void> {
  const def = activities[activity] as ActivityDef;
  const send = (action: unknown) => page.evaluate((a) => (window as unknown as { __mb: { dispatch(x: unknown): void } }).__mb.dispatch(a), action);
  const answer = (value: unknown) => page.evaluate((v) => (window as unknown as { __mb: { answer(x: unknown): void } }).__mb.answer(v), value);
  type Pz = { kind: string; k: number; m: number; n: number; a: number; b: number; sum: number; diff: number; op?: string; left: number; right: number; answer: number; tens: number; ones: number; tensChoices?: number[] };
  for (let guard = 0; guard < 150; guard++) {
    const s = (await state(page)) as (Awaited<ReturnType<typeof state>> & { result: unknown; askStage?: string; counted?: number[] }) | null;
    if (s === null || s.result !== null) return; // null: 풀이가 끝나 단계 화면을 벗어났다
    const p = s.problem as unknown as Pz;
    if (s.phase === 'manipulate') {
      const slots = def.slots(s as never);
      const used = new Set(s.pieces.flatMap((x) => (x.slot === null ? [] : [x.slot])));
      const countIn = (zone: string) => slots.filter((c) => used.has(c.id) && c.zone === zone).length;
      // 만들기는 막대 → 낱개 순으로 목표만큼 놓고 다 했어요. 나머지는 낱개를 빈 칸에 차례로 놓는다.
      const wanted = p.kind === 'build' ? (countIn('rod') < Math.floor(p.n / 10) ? 'rod' : countIn('unit') < p.n % 10 ? 'unit' : null) : 'any';
      if (p.kind === 'groups' && activity === 'skip-count') {
        // 4권 2단계: 아직 안 센 접시(10씩은 막대)의 블록을 차례로 누른다
        const g = (s.counted ?? []).length;
        await send({ t: 'tap', pieceId: p.k === 10 ? `r${g}` : `g${g}u0` });
      } else if (p.kind === 'groups' && activity === 'build-groups') {
        // 4권 3단계: 접시마다 k개씩 m개 접시를 채우고 "다 했어요"
        const plate = Array.from({ length: p.m }, (_, i) => i).find((i) => countIn(`plate:${i}`) < p.k);
        if (plate === undefined) await send({ t: 'submit' });
        else {
          const piece = s.pieces.find((x) => !x.fixed && x.slot === null) as { id: string };
          const slot = slots.find((c) => c.zone === `plate:${plate}` && !used.has(c.id)) as { center: { x: number; y: number } };
          await send({ t: 'drop', pieceId: piece.id, at: slot.center });
        }
      } else if (p.kind === 'sub') {
        // 3권: 틀 밖 낱개를 강의 빈 칸으로 덜어 내고, 낱개가 모자라면 막대를 눌러 푼다
        const outside = s.pieces.filter((x) => x.kind === 'unit' && !(x.slot ?? '').startsWith('rv'));
        const free = slots.find((c) => c.zone === 'river' && !used.has(c.id));
        if (outside[0] !== undefined && free !== undefined) await send({ t: 'drop', pieceId: outside[0].id, at: free.center });
        else await send({ t: 'tap', pieceId: (s.pieces.find((x) => x.kind === 'rod') as { id: string }).id });
      } else if (wanted === null) await send({ t: 'submit' });
      else {
        const piece = s.pieces.find((x) => (wanted === 'any' || x.kind === wanted) && !x.fixed && x.slot === null) as { id: string };
        const slot = slots.find((c) => (wanted === 'any' ? c.zone !== 'plate:ref' : c.zone === wanted) && !used.has(c.id)) as { center: { x: number; y: number } };
        await send({ t: 'drop', pieceId: piece.id, at: slot.center });
      }
    } else if (s.phase === 'ask') {
      if (p.kind === 'compare') await answer(p.left > p.right ? 'left' : 'right');
      else if (p.kind === 'fill') await answer(p.answer);
      else if (p.kind === 'bundle') await answer({ tens: p.tens, ones: p.ones });
      else if (p.kind === 'count' || p.kind === 'picture') await answer(p.n);
      else if (p.kind === 'groups') await answer(p.answer);
      else if (p.kind === 'equation' && p.op === 'x' && s.askStage !== 'sum') {
        // 4권 5단계: "□개씩 □묶음" 두 줄 카드를 눌러 고른다(M8.1 §1.3). 한 줄만 고르면 답이 나가지 않는다.
        await placeCard(page, 0, p.a).click();
        await placeCard(page, 1, p.b).click();
        await expect.poll(async () => ((await state(page)) as unknown as { askStage?: string }).askStage).toBe('sum');
      } else if (p.kind === 'equation') await answer(s.askStage === 'sum' ? p.sum : p.op === undefined ? { a: p.a, b: p.b } : { a: p.a, b: p.b, op: p.op });
      else if (p.kind === 'sub') await answer(p.tensChoices === undefined ? p.diff : { tens: Math.floor(p.diff / 10), ones: p.diff % 10 });
      else await answer(p.tensChoices === undefined ? p.sum : { tens: Math.floor(p.sum / 10), ones: p.sum % 10 });
    }
    await page.waitForTimeout(100);
  }
  throw new Error('풀이가 끝나지 않았다');
}

const ORDER: Array<{ id: string; activity: ActivityType; confirm: boolean }> = [
  { id: COUNT, activity: 'count-objects', confirm: false },
  { id: FILL, activity: 'ten-frame-fill', confirm: false },
  { id: BUNDLE, activity: 'bundle-ten', confirm: true },
  { id: PLACE, activity: 'place-value-build', confirm: false },
  { id: COMBINE, activity: 'combine', confirm: false },
  { id: 'math.b2.s2', activity: 'ten-frame-add', confirm: false },
  { id: CROSS, activity: 'cross-ten', confirm: true },
  { id: EQ, activity: 'to-equation', confirm: false },
];

test('전 단계 완주(K8): 1·2권 8단계를 순서대로 풀고 부모 확인(PIN) 두 번을 거치면 지도에 모두 채워지고 두 권 도장이 찍힌다', async ({ page, playwright, app }) => {
  test.setTimeout(420_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  const errors = watchErrors(page);
  await enableDebugHook(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${app.origin}/#/map/${id}`);
  const map = page.locator('[data-screen="map"]');
  await expect(map).toBeVisible();
  let pins = 0;
  let cards = 0;
  for (const [i, step] of ORDER.entries()) {
    await expect(page.locator(`.dot[data-step="${step.id}"]`)).toHaveAttribute('data-state', 'open');
    for (const later of ORDER.slice(i + 1)) await expect(page.locator(`.dot[data-step="${later.id}"]`)).toHaveAttribute('data-state', 'locked');
    await page.locator('[data-testid="resume"]').click();
    await expect(page.locator('[data-screen="step"]')).toBeVisible();
    await ready(page);
    await solveCurrent(page, step.activity);
    if (step.confirm) {
      await expect(page.locator('[data-screen="step"][data-explain="true"]')).toBeVisible({ timeout: 20_000 });
      await page.locator('[data-testid="understood"]').click();
      await expect(page.locator('.pin-pad')).toBeVisible();
      await typePin(page, PIN);
      pins += 1;
    }
    await expect(map).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(`.dot[data-step="${step.id}"]`)).toHaveAttribute('data-state', 'complete');
    expect((await progressOf(api, id))[step.id]?.state).toBe('complete');
    const lastOfBook = step.id === PLACE ? 'math.b1' : step.id === EQ ? 'math.b2' : null;
    if (lastOfBook !== null) {
      // 권을 마치면 조용한 카드가 한 번 뜨고, 닫으면 지도에 도장이 남는다(카드는 "이어서 하기"를 가린다)
      await expect(page.locator('[data-testid="book-card"]')).toHaveCount(1);
      await page.locator('[data-testid="book-card-close"]').click();
      await expect(page.locator('[data-testid="book-card"]')).toHaveCount(0);
      await expect(page.locator(`[data-book="${lastOfBook}"] .stamp`)).toBeVisible();
      cards += 1;
      await expect.poll(async () => ((await (await api.get(`/api/profiles/${id}/achievements`)).json()) as { bookIds: string[] }).bookIds.length, { timeout: 10_000 }).toBe(cards);
    }
  }
  expect(cards).toBe(2);
  expect(pins).toBe(2);
  await expect(page.locator('.dot.filled')).toHaveCount(8);
  await expect(page.locator('[data-book="math.b2"] .stamp')).toBeVisible();
  await expect(page.locator('[data-testid="book-card"]')).toHaveCount(0);
  expect(errors).toEqual([]);
  await api.dispose();
});


// ---- Task 41: 3권 완주(K8) ----
const B3_ORDER: Array<{ id: string; activity: ActivityType; confirm: boolean }> = [
  { id: 'math.b3.s1', activity: 'take-away', confirm: false },
  { id: 'math.b3.s2', activity: 'ten-frame-take', confirm: false },
  { id: 'math.b3.s3', activity: 'break-ten', confirm: true },
  { id: 'math.b3.s4', activity: 'to-equation', confirm: false },
];

test('3권 완주(K8): 1·2권을 깨끗이 마친 아이는 3권 1단계만 열려 있고, 4단계를 차례로 풀어 3단계 부모 확인(PIN) 한 번 뒤 3권 도장이 찍힌다', async ({ page, playwright, app }) => {
  test.setTimeout(420_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockEquation(api, id); // 1·2권 7단계(핵심 두 단계는 부모 확인까지)
  const last = { eventId: 'e2e-unlock-' + EQ, ts: new Date().toISOString(), device: 'other', stepId: EQ, type: 'answer', value: { a: 17, b: 8 }, correct: true, helpShown: false, problemKey: 'equation:17+8', msSinceProblemStart: 1000 };
  expect((await api.post(`/api/profiles/${id}/events`, { data: [last] })).status()).toBe(200);
  expect((await progressOf(api, id))[EQ]?.state).toBe('complete');
  // 1·2권 카드는 이미 본 것으로 적어 둔다(카드는 지도에서 권마다 한 번, 다음 방문에 하나씩 뜨므로 3권 카드와 섞이지 않게)
  const seen = [{ book: 'math.b1', step: 'math.b1.s4' }, { book: 'math.b2', step: EQ }].map((x) => ({ eventId: 'e2e-card-' + x.book, ts: new Date().toISOString(), device: 'other', stepId: x.step, type: 'book_complete', bookId: x.book }));
  expect((await api.post(`/api/profiles/${id}/events`, { data: seen })).status()).toBe(200);
  const errors = watchErrors(page);
  await enableDebugHook(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${app.origin}/#/map/${id}`);
  const map = page.locator('[data-screen="map"]');
  await expect(map).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator('[data-testid="book-card"]')).toHaveCount(0); // 1·2권 카드는 위에서 이미 본 것으로 적었다
  const b3 = page.locator('[data-book="math.b3"]');
  await expect(b3).toHaveAttribute('data-available', 'true');
  await expect(b3).not.toContainText('곧 열려요');
  await expect(page.locator('[data-book="math.b4"]')).not.toContainText('곧 열려요'); // 4권도 열린다(3권을 마치기 전엔 단계가 잠겨 있다)
  await expect(page.locator('.dot.filled')).toHaveCount(8);
  await expect(page.locator('[data-book="math.b3"] .dot')).toHaveCount(4);
  await expect(page.locator('[data-book="math.b4"] .dot')).toHaveCount(5);
  await expect(b3.locator('[data-testid="sculpture"]')).toHaveCount(0);
  let pins = 0;
  for (const [i, step] of B3_ORDER.entries()) {
    await expect(page.locator(`.dot[data-step="${step.id}"]`)).toHaveAttribute('data-state', 'open');
    for (const later of B3_ORDER.slice(i + 1)) await expect(page.locator(`.dot[data-step="${later.id}"]`)).toHaveAttribute('data-state', 'locked');
    await page.locator('[data-testid="resume"]').click();
    await expect(page.locator('[data-screen="step"]')).toBeVisible();
    await ready(page);
    await solveCurrent(page, step.activity);
    if (step.confirm) {
      await expect(page.locator('[data-screen="step"][data-explain="true"]')).toBeVisible({ timeout: 20_000 });
      await page.locator('[data-testid="understood"]').click();
      await expect(page.locator('.pin-pad')).toBeVisible();
      await typePin(page, PIN);
      pins += 1;
    }
    await expect(map).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(`.dot[data-step="${step.id}"]`)).toHaveAttribute('data-state', 'complete');
    expect((await progressOf(api, id))[step.id]?.state).toBe('complete');
  }
  expect(pins).toBe(1);
  // 권을 마치면 카드가 한 번 뜨고, 닫으면 3권에 도장이 남는다
  await expect(page.locator('[data-testid="book-card"]')).toHaveCount(1, { timeout: 15_000 });
  await page.locator('[data-testid="book-card-close"]').click();
  await expect(page.locator('[data-testid="book-card"]')).toHaveCount(0);
  await expect(b3.locator('.stamp')).toBeVisible();
  await expect(b3.locator('[data-testid="sculpture"]')).toBeVisible();
  expect(await b3.locator('[data-testid="sculpture"]').evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0); // 조형물이 실제로 그려졌다
  await expect.poll(async () => ((await (await api.get(`/api/profiles/${id}/achievements`)).json()) as { bookIds: string[] }).bookIds.length, { timeout: 10_000 }).toBe(3);
  await expect(page.locator('.dot.filled')).toHaveCount(12);
  // 부모 보기 표에 3권 단계 4개가 나온다
  await page.locator('[data-testid="adult"]').click();
  await expect(page.locator('.pin-pad')).toBeVisible();
  await typePin(page, PIN);
  await page.locator('[data-testid="to-parent"]').click();
  await expect(page.locator('[data-screen="parent"]')).toBeVisible();
  const content = loadContentFile(REAL_CONTENT);
  const b3Titles = (content.books.find((b) => b.id === 'math.b3')?.steps ?? []).map((s) => s.title);
  expect(b3Titles).toHaveLength(4);
  const rows = page.locator('[data-testid="summary-row"]');
  await expect(rows).toHaveCount(12);
  for (const [i, t] of b3Titles.entries()) await expect(rows.nth(8 + i).locator('td').nth(1)).toHaveText(t);
  expect(errors).toEqual([]);
  await api.dispose();
});

// ---- Task 49: 4권 완주(K8) ----
const B4_ORDER: Array<{ id: string; activity: ActivityType; confirm: boolean }> = [
  { id: 'math.b4.s1', activity: 'make-groups', confirm: false },
  { id: 'math.b4.s2', activity: 'skip-count', confirm: false },
  { id: 'math.b4.s3', activity: 'build-groups', confirm: true },
  { id: 'math.b4.s4', activity: 'times-of', confirm: false },
  { id: 'math.b4.s5', activity: 'to-equation', confirm: false },
];

/** 1–3권 12단계를 깨끗한 풀이 한 번씩으로 채우고(핵심 b1.s3·b2.s3·b3.s3는 부모 확인까지), 세 권의 카드를 이미 본 것으로 적는다. 4권 1단계만 열린다. */
async function finishBooks123(api: APIRequestContext, id: string): Promise<void> {
  const { token } = await (await api.post('/api/pin/verify', { data: { pin: PIN } })).json();
  const content = loadContentFile(REAL_CONTENT);
  const steps = content.books.filter((b) => ['math.b1', 'math.b2', 'math.b3'].includes(b.id)).flatMap((b) => b.steps);
  expect(steps).toHaveLength(12);
  for (const [i, step] of steps.entries()) {
    const ev = { eventId: `e2e-b4-seed-${i}`, ts: new Date().toISOString(), device: 'other', stepId: step.id, type: 'answer', value: 1, correct: true, helpShown: false, problemKey: `seed${i}`, msSinceProblemStart: 1000 };
    expect((await api.post(`/api/profiles/${id}/events`, { data: [ev] })).status()).toBe(200);
    if (step.mastery.parentConfirm) {
      expect((await progressOf(api, id))[step.id]?.state).toBe('awaitingConfirm');
      expect((await api.post(`/api/profiles/${id}/steps/${step.id}/confirm`, { headers: { 'x-parent-token': token as string } })).status()).toBe(200);
    }
    expect((await progressOf(api, id))[step.id]?.state).toBe('complete');
  }
  const seen = [['math.b1', 'math.b1.s4'], ['math.b2', 'math.b2.s4'], ['math.b3', 'math.b3.s4']].map(([book, step]) => ({ eventId: 'e2e-card-' + book, ts: new Date().toISOString(), device: 'other', stepId: step, type: 'book_complete', bookId: book }));
  expect((await api.post(`/api/profiles/${id}/events`, { data: seen })).status()).toBe(200);
}

test('4권 완주(K8): 1–3권을 깨끗이 마친 아이는 4권 1단계만 열려 있고, 5단계를 차례로 풀어 3단계 부모 확인(PIN) 한 번 뒤 4권 도장이 찍힌다', async ({ page, playwright, app }) => {
  test.setTimeout(600_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await finishBooks123(api, id);
  const errors = watchErrors(page);
  await enableDebugHook(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${app.origin}/#/map/${id}`);
  const map = page.locator('[data-screen="map"]');
  await expect(map).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator('[data-testid="book-card"]')).toHaveCount(0); // 1–3권 카드는 이미 본 것으로 적었다
  const b4 = page.locator('[data-book="math.b4"]');
  await expect(b4).toHaveAttribute('data-available', 'true');
  await expect(page.locator('[data-testid="soon"], .soon')).toHaveCount(0);
  await expect(page.locator('.dot.filled')).toHaveCount(12);
  await expect(b4.locator('.dot')).toHaveCount(5);
  await expect(b4.locator('[data-testid="sculpture"]')).toHaveCount(0);
  let pins = 0;
  for (const [i, step] of B4_ORDER.entries()) {
    await expect(page.locator(`.dot[data-step="${step.id}"]`)).toHaveAttribute('data-state', 'open');
    for (const later of B4_ORDER.slice(i + 1)) await expect(page.locator(`.dot[data-step="${later.id}"]`)).toHaveAttribute('data-state', 'locked');
    await page.locator('[data-testid="resume"]').click();
    await expect(page.locator('[data-screen="step"]')).toBeVisible();
    await ready(page);
    await solveCurrent(page, step.activity);
    if (step.confirm) {
      await expect(page.locator('[data-screen="step"][data-explain="true"]')).toBeVisible({ timeout: 20_000 });
      await page.locator('[data-testid="understood"]').click();
      await expect(page.locator('.pin-pad')).toBeVisible();
      await typePin(page, PIN);
      pins += 1;
    }
    await expect(map).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(`.dot[data-step="${step.id}"]`)).toHaveAttribute('data-state', 'complete');
    expect((await progressOf(api, id))[step.id]?.state).toBe('complete');
  }
  expect(pins).toBe(1);
  await expect(page.locator('[data-testid="book-card"]')).toHaveCount(1, { timeout: 15_000 });
  await page.locator('[data-testid="book-card-close"]').click();
  await expect(page.locator('[data-testid="book-card"]')).toHaveCount(0);
  await expect(b4.locator('.stamp')).toBeVisible();
  await expect(b4.locator('[data-testid="sculpture"]')).toBeVisible();
  expect(await b4.locator('[data-testid="sculpture"]').evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0); // 조형물이 실제로 그려졌다
  await expect.poll(async () => ((await (await api.get(`/api/profiles/${id}/achievements`)).json()) as { bookIds: string[] }).bookIds.length, { timeout: 10_000 }).toBe(4);
  await expect(page.locator('.dot.filled')).toHaveCount(17);
  // 부모 보기 표에 4권 단계 5개가 나온다
  await page.locator('[data-testid="adult"]').click();
  await expect(page.locator('.pin-pad')).toBeVisible();
  await typePin(page, PIN);
  await page.locator('[data-testid="to-parent"]').click();
  await expect(page.locator('[data-screen="parent"]')).toBeVisible();
  const b4Titles = (loadContentFile(REAL_CONTENT).books.find((b) => b.id === 'math.b4')?.steps ?? []).map((s) => s.title);
  expect(b4Titles).toHaveLength(5);
  const rows = page.locator('[data-testid="summary-row"]');
  await expect(rows).toHaveCount(17);
  for (const [i, t] of b4Titles.entries()) await expect(rows.nth(12 + i).locator('td').nth(1)).toHaveText(t);
  expect(errors).toEqual([]);
  await api.dispose();
});

// ---- Task 31: 있던 블록(노란색)과 옮겨서 더한 블록(연두색)이 화면에서 다른 색으로 보인다 ----

// 색 계열(노랑·연두)에 묶지 않는다: COLORS.added 한 곳만 바꿔도 통과해야 한다.
// 있던 블록끼리·옮긴 블록끼리는 서로 비슷하고, 두 무리의 평균색은 뚜렷이 다르면 된다.
const WITHIN_MAX = 35; // 같은 무리 안에서 평균과의 거리 상한(조명·그림자 차이)
const BETWEEN_MIN = 50; // 두 무리 평균색의 거리 하한
function expectTwoTones(old: Rgb[], added: Rgb[]): void {
  const info = JSON.stringify({ old, added });
  const [mo, ma] = [meanRgb(old), meanRgb(added)];
  for (const x of old) expect(rgbDist(x, mo), info).toBeLessThan(WITHIN_MAX);
  for (const x of added) expect(rgbDist(x, ma), info).toBeLessThan(WITHIN_MAX);
  expect(rgbDist(mo, ma), info).toBeGreaterThan(BETWEEN_MIN);
}
const SHOTS = '.e2e-shots/t31';

test('math.b1.s2: 옮겨서 더한 낱개만 연두색이고, 처음부터 있던 낱개는 노란색이다(옮기기 전·후)', async ({ page, playwright, app }, info) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockFill(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, FILL);
  // 3개를 옮겨도 틀이 차지 않는 문제(a ≤ 6)로 간다.
  for (let i = 0; i < 60 && (await state(page)).problem.a > 6; i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  const a = (await state(page)).problem.a;
  expect(a).toBeLessThanOrEqual(6);
  const fixed = (await state(page)).pieces.filter((p) => p.fixed);
  expect(fixed).toHaveLength(a);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('10칸을 채워 볼까?');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-b1s2-before.png` });
  const loose = (await state(page)).pieces.filter((p) => !p.fixed).map((p) => p.id);

  const moved: string[] = [];
  for (let i = 0; i < 3; i++) {
    const id0 = loose[i] as string;
    const to = slotXY(a + i);
    await dragTo(page, (await pieceAt(page, id0)) as [number, number], await clientOf(page, to.x, to.y));
    await expect.poll(async () => (await state(page)).pieces.find((p) => p.id === id0)?.slot).toBe('f' + (a + i));
    await expectPieceAtLogic(page, id0, to.x, to.y);
    moved.push(id0);
  }
  expect((await state(page)).phase).toBe('manipulate');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-b1s2-after.png` });

  const at = async (ids: string[]) => Promise.all(ids.map(async (p) => (await pieceAt(page, p)) as [number, number]));
  const shot = await pixelsAt(page, [...(await at(fixed.map((p) => p.id))), ...(await at(moved))]);
  const old = shot.slice(0, a);
  const added = shot.slice(a);
  expectTwoTones(old, added); // 있던 a개 한 색, 옮긴 3개 다른 한 색
  expect(errors).toEqual([]);
  await api.dispose();
});

test('math.b2.s3: 옮겨서 더한 낱개는 연두색, 틀의 있던 낱개는 노란색(2권)', async ({ page, playwright, app }, info) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await unlockCross(api, id);
  const errors = watchErrors(page);
  await openStep(page, app.origin, id, CROSS);
  // 한 개를 옮겨도 틀이 차지 않는 문제(낱개 ≤ 8)로 간다.
  for (let i = 0; i < 60 && ((await crossOf(page)).a % 10 > 8 || (await crossOf(page)).a % 10 === 0); i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  const p = await crossOf(page);
  const ones = p.a % 10;
  const s0 = await state(page);
  const fixed = s0.pieces.filter((x) => x.fixed && x.kind === 'unit').map((x) => x.id);
  expect(fixed).toHaveLength(ones);
  const mover = s0.pieces.find((x) => !x.fixed) as { id: string };
  const to = slotXY(ones);
  await dragTo(page, (await pieceAt(page, mover.id)) as [number, number], await clientOf(page, to.x, to.y));
  await expect.poll(async () => (await state(page)).pieces.find((x) => x.id === mover.id)?.slot).toBe('f' + ones);
  await expectPieceAtLogic(page, mover.id, to.x, to.y);
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-b2s3-after.png` });
  const shot = await pixelsAt(page, [...(await Promise.all(fixed.map(async (f) => (await pieceAt(page, f)) as [number, number]))), (await pieceAt(page, mover.id)) as [number, number]]);
  expectTwoTones(shot.slice(0, ones), shot.slice(ones));
  expect(errors).toEqual([]);
  await api.dispose();
});

// 지도에서 단계 고르기(T33): 끝낸 단계는 복습, 잠긴 단계는 미리 하기(진도에 세지 않는다). 잠긴 단계 미리 하기는 부모 PIN(PEEK_NEEDS_PIN=true)과 메모리 허가를 거친다.
const SKEY = 'math.b2.s3';
const openMap = async (page: Page, origin: string, id: string): Promise<void> => {
  await enableDebugHook(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${origin}/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
};

test('지도 복습: 채워진 동그라미를 누르면 그 단계가 열리고, 한 문제를 맞혀도 지도로 나가지 않고 다음 문제가 나온다', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  const solved = { eventId: 'e2e-done-' + COUNT, ts: new Date().toISOString(), device: 'other', stepId: COUNT, type: 'answer', value: 7, correct: true, helpShown: false, problemKey: 'count:7', msSinceProblemStart: 1000 };
  expect((await api.post(`/api/profiles/${id}/events`, { data: [solved] })).status()).toBe(200);
  expect((await progressOf(api, id))[COUNT]?.state).toBe('complete');
  const errors = watchErrors(page);
  await openMap(page, app.origin, id);
  const dot = page.locator(`.dot[data-step="${COUNT}"]`);
  await expect(dot).toHaveAttribute('data-state', 'complete');
  const box = (await dot.boundingBox()) as { width: number; height: number };
  expect(box.width).toBeGreaterThanOrEqual(48);
  expect(box.height).toBeGreaterThanOrEqual(48);
  await dot.click();
  await expect(page.locator('[data-screen="step"][data-mode="review"]')).toBeVisible();
  await ready(page);
  await skipTo(page, 'count');
  const { problem } = await state(page);
  await placeAll(page, 'drag');
  await cardLabeled(page, problem.n as number).click();
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(0, { timeout: 20_000 }); // 맞힌 뒤 다음 문제로 넘어간다
  // 다음 문제가 시작됨: 비교 문제는 질문(ask)으로 바로 시작하므로 phase 대신 "방금 푼 결과가 지워진 새 문제"인지 본다.
  await expect.poll(async () => {
    const s = (await state(page)) as unknown as { phase: string; result: unknown };
    return s.result === null && (s.phase === 'manipulate' || s.phase === 'ask');
  }, { timeout: 20_000 }).toBe(true);
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0);
  await page.waitForTimeout(1500); // 지도로 쫓겨나지 않는다
  await expect(page.locator('[data-screen="step"][data-mode="review"]')).toBeVisible();
  expect((await progressOf(api, id))[COUNT]?.state).toBe('complete');
  await page.locator('.back-button').click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  expect(errors).toEqual([]);
  await api.dispose();
});

const padOf = (page: Page) => page.locator('.pin-pad');
const peekDot = (page: Page, key = SKEY) => page.locator(`.dot[data-step="${key}"]`);
const noStepScreen = (page: Page) => expect(page.locator('[data-screen="step"]')).toHaveCount(0);
// 지도에서 잠긴 동그라미 → PIN → peek 단계(허가는 메모리에만 있다)
const peekViaPin = async (page: Page, key = SKEY): Promise<void> => {
  await peekDot(page, key).click();
  await expect(padOf(page)).toBeVisible();
  await typePin(page, PIN);
  await expect(page.locator('[data-screen="step"][data-mode="peek"]')).toBeVisible({ timeout: 20_000 });
};

test('지도 미리 하기(PIN): 잠긴 2권 3단계 동그라미 → PIN 패드 → 맞는 PIN이면 peek 단계가 열리고 주소 끝이 /peek', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  const errors = watchErrors(page);
  await openMap(page, app.origin, id);
  await expect(peekDot(page)).toHaveAttribute('data-state', 'locked');
  await peekDot(page).click();
  await expect(padOf(page)).toBeVisible();
  await expect(page.locator('.pin-title')).toHaveText('어른 PIN을 눌러 주세요');
  await noStepScreen(page); // PIN 전에는 열리지 않는다
  await typePin(page, PIN);
  await expect(page.locator('[data-screen="step"][data-mode="peek"]')).toBeVisible({ timeout: 20_000 });
  await expect(padOf(page)).toHaveCount(0);
  await ready(page);
  expect(page.url()).toMatch(new RegExp(`/${SKEY}/peek$`));
  expect((await progressOf(api, id))[SKEY]?.state).toBe('locked');
  expect(errors).toEqual([]);
  await api.dispose();
});

test('지도 미리 하기(PIN): 패드를 닫으면 지도에 남고, 다시 누르면 패드가 다시 뜬다', async ({ page, playwright, app }) => {
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await openMap(page, app.origin, id);
  for (let i = 0; i < 2; i++) {
    await peekDot(page).click();
    await expect(padOf(page)).toBeVisible();
    await page.locator('.pin-pad [data-key="close"]').click();
    await expect(padOf(page)).toHaveCount(0);
    await expect(page.locator('[data-screen="map"]')).toBeVisible();
    await noStepScreen(page);
  }
  await api.dispose();
});

test('지도 미리 하기(PIN): 틀린 PIN이면 단계에 들어가지 않고 패드가 남는다. 이어서 맞는 PIN을 넣으면 열린다', async ({ page, playwright, app }) => {
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await openMap(page, app.origin, id);
  await peekDot(page).click();
  await typePin(page, '0000');
  await expect(page.locator('.pin-message')).toContainText('다시 해 주세요');
  await expect(padOf(page)).toBeVisible();
  await noStepScreen(page);
  await typePin(page, PIN);
  await expect(page.locator('[data-screen="step"][data-mode="peek"]')).toBeVisible({ timeout: 20_000 });
  await api.dispose();
});

test('미리 하기 허가는 메모리에만 있다: 새로고침·주소 직접 입력(새 페이지)·지도에 갔다 뒤로 가기·다른 잠긴 단계 주소는 모두 지도로 간다', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await openMap(page, app.origin, id);
  const peekUrl = `${app.origin}/#/step/${id}/${SKEY}/peek`;
  // 새로고침
  await peekViaPin(page);
  await page.reload();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await noStepScreen(page);
  // 주소 직접 입력(새 페이지)
  const fresh = await page.context().newPage();
  await enableDebugHook(fresh);
  await fresh.goto(peekUrl);
  await expect(fresh.locator('[data-screen="map"]')).toBeVisible();
  await noStepScreen(fresh);
  await expect(padOf(fresh)).toHaveCount(0);
  await fresh.close();
  // 같은 아이의 다른 잠긴 단계 주소는 지도로 간다. 단계 화면을 떠날 때 허가가 먼저 지워지므로 여기서는 stepId 섞임을 가려내지 못한다(그 구분은 tests/client/peekGrant.test.ts가 본다).
  await peekViaPin(page);
  await page.goto(`${app.origin}/#/step/${id}/${FILL}/peek`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await noStepScreen(page);
  // 지도로 나갔다가 뒤로 가기: 허가가 없어 지도에 남는다
  await peekViaPin(page);
  await page.locator('.back-button').click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await noStepScreen(page);
  await expect(padOf(page)).toHaveCount(0);
  await api.dispose();
});

test('끝낸 단계(복습)·열린 단계(일반)는 PIN 패드 없이 열린다', async ({ page, playwright, app }) => {
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  const solved = { eventId: 'e2e-pin-done-' + COUNT, ts: new Date().toISOString(), device: 'other', stepId: COUNT, type: 'answer', value: 7, correct: true, helpShown: false, problemKey: 'count:7', msSinceProblemStart: 1000 };
  expect((await api.post(`/api/profiles/${id}/events`, { data: [solved] })).status()).toBe(200);
  await openMap(page, app.origin, id);
  await peekDot(page, COUNT).click(); // 끝낸 단계 → 복습
  await expect(page.locator('[data-screen="step"][data-mode="review"]')).toBeVisible({ timeout: 20_000 });
  await expect(padOf(page)).toHaveCount(0);
  await page.locator('.back-button').click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await peekDot(page, FILL).click(); // 열린 단계 → 일반
  await expect(page.locator('[data-screen="step"][data-mode="normal"]')).toBeVisible({ timeout: 20_000 });
  await expect(padOf(page)).toHaveCount(0);
  await api.dispose();
});

test('미리 하기 주소를 직접 열면(허가 없음) 잠긴 단계도 지도로 돌아가고, review·normal 주소도 지도로 돌아간다', async ({ page, playwright, app }) => {
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await enableDebugHook(page);
  for (const tail of ['peek', 'review', '']) {
    await page.goto(`${app.origin}/#/step/${id}/${SKEY}/${tail}`); // 해시만 바뀌므로 라우터가 다시 그린다
    await expect(page.locator('[data-screen="map"]')).toBeVisible();
    await noStepScreen(page);
  }
  await api.dispose();
});

test('미리 하기: 한 문제를 맞혀도 서버 진도에서 그 단계는 여전히 locked', async ({ page, playwright, app }) => {
  test.setTimeout(90_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  const errors = watchErrors(page);
  await openMap(page, app.origin, id);
  await peekViaPin(page, FILL);
  await ready(page);
  const a = (await state(page)).problem.a;
  await fillFrame(page);
  await cardLabeled(page, 10 - a).click();
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(() => outboxSize(page), { timeout: 20_000 }).toBe(0); // 이벤트가 서버에 닿았다
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-screen="step"][data-mode="peek"]')).toBeVisible(); // 지도로 쫓겨나지 않는다
  expect((await progressOf(api, id))[FILL]).toEqual(expect.objectContaining({ state: 'locked', cleanKeys: [] }));
  await page.locator('.back-button').click();
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect(page.locator(`.dot[data-step="${FILL}"]`)).toHaveAttribute('data-state', 'locked');
  expect(errors).toEqual([]);
  await api.dispose();
});


test('열린 단계를 review 주소로 열면 normal로 열리고 주소가 고쳐진다(풀이가 서버에서 사라지지 않게). peek 주소는 허가가 없어 지도로 간다', async ({ page, playwright, app }) => {
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api, 'drag');
  await enableDebugHook(page);
  // peek 주소는 허가가 없어 지도로 간다(PIN을 켠 뒤). review 주소는 열린 단계라 normal로 열리고 주소가 고쳐진다.
  await page.goto(`${app.origin}/#/step/${id}/${COUNT}/peek`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible({ timeout: 20_000 });
  await noStepScreen(page);
  await page.goto(`${app.origin}/#/step/${id}/${COUNT}/review`);
  await expect(page.locator('[data-screen="step"][data-mode="normal"]')).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(new RegExp(`/${COUNT}$`));
  await api.dispose();
});
