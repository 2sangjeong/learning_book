import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type APIRequestContext, expect, type Page, test as base } from '@playwright/test';
import { makeQuickContent } from '../../scripts/make-quick-content.js';
import { loadContentFile } from '../../src/content/loader.js';
import { REAL_CONTENT } from '../fixtures/paths.js';
import { UNBUNDLE_MS } from '../../src/client/view3d/views/blockView.js';
import { clientOf, dragTo, expectPieceAtLogic, type Mb, meanRgb, pieceAt, pixelsAt, type Rgb, rgbDist, state } from './helpers.js';
import { type App, startApp } from './server.js';

// 3권 빼기 강 1–3단계의 실제 화면 시험(T39)과 4단계 그림을 식으로(T40). 3권은 아직 지도에 없으므로(available:false) 미리 하기 주소로 연다(진도에 세지 않는다).
// 정상 경로(진도·완료)는 T41에서 본다. 여기서는 단계 흐름, X 표시 없음, 같이 세기 순서, 강 판·덜어 낸 색, 막대 풀기를 본다.
const PIN = '1234';
const S1 = 'math.b3.s1';
const S2 = 'math.b3.s2';
const S3 = 'math.b3.s3';
const S4 = 'math.b3.s4';
const SHOTS = '.e2e-shots/m7';
const LANDSCAPE = { width: 1180, height: 820 };
const PORTRAIT = { width: 820, height: 1180 };
const VIEWPORTS = [LANDSCAPE, PORTRAIT];
const vpName = (vp: { width: number; height: number }): string => `${vp.width}x${vp.height}`;

let quickFile = '';
let tmpDir = '';
base.beforeAll(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'mb-sub-'));
  quickFile = join(tmpDir, 'math.quick.json');
  writeFileSync(quickFile, JSON.stringify(makeQuickContent(loadContentFile(REAL_CONTENT))));
  mkdirSync(SHOTS, { recursive: true });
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

async function makeChild(api: APIRequestContext): Promise<string> {
  expect((await api.post('/api/pin/setup', { data: { pin: PIN } })).status()).toBe(201);
  const { token } = await (await api.post('/api/pin/verify', { data: { pin: PIN } })).json();
  const created = await api.post('/api/profiles', { headers: { 'x-parent-token': token }, data: { name: '시험아이', icon: 'bear', defaults: { voice: false, interaction: 'drag' } } });
  expect(created.status()).toBe(201);
  return (await created.json()).id;
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|Refused to apply a stylesheet/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

async function openPeek(page: Page, origin: string, id: string, step: string, vp = LANDSCAPE): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('debug', '1');
    localStorage.setItem('debug.collapsed.v1', '1'); // 확인용 겹침 화면이 무대를 가리지 않게 접는다
  });
  await page.setViewportSize(vp);
  await page.goto(`${origin}/#/step/${id}/${step}/peek`);
  await expect(page.locator('[data-screen="step"][data-mode="peek"]')).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => '__mb' in window && (window as unknown as { __mb: Mb }).__mb.state() !== null);
}

interface Sub {
  kind: string;
  a: number;
  b: number;
  diff: number;
  choices: number[];
  tensChoices?: number[];
  onesChoices?: number[];
}
interface Piece {
  id: string;
  kind: string;
  slot: string | null;
}
const subOf = async (page: Page): Promise<Sub> => (await state(page)).problem as unknown as Sub;
const piecesOf = async (page: Page): Promise<Piece[]> => (await state(page)).pieces;
const inRiver = (p: Piece): boolean => p.slot?.startsWith('rv') === true;

/** 칸 id의 로직 좌표: 틀 f (0,0), 둘째 틀 g (0,2.5), 강 rv (7 + i % 5, floor(i / 5)) */
function slotXYOf(slot: string): { x: number; y: number } {
  const m = /^(rv|f|g)(\d+)$/.exec(slot);
  if (m === null) throw new Error('모르는 칸: ' + slot);
  const i = Number(m[2]);
  const ox = m[1] === 'rv' ? 7 : 0;
  const oy = m[1] === 'g' ? 2.5 : 0;
  return { x: ox + (i % 5), y: oy + Math.floor(i / 5) };
}

/** 원하는 문제가 나올 때까지 "다른 문제"를 누른다. */
async function skipUntil(page: Page, ok: (p: Sub) => boolean): Promise<Sub> {
  for (let i = 0; i < 80 && !ok(await subOf(page)); i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  const p = await subOf(page);
  expect(ok(p), JSON.stringify(p)).toBe(true);
  return p;
}

/** 조각을 칸으로 끌어 놓고, 규칙이 그 칸에 놓을 때까지·움직임이 끝날 때까지 기다린다. */
async function dragToSlot(page: Page, id: string, slot: string): Promise<void> {
  const before = (await piecesOf(page)).find((p) => p.id === id) as Piece;
  const at = slotXYOf(before.slot as string);
  await expectPieceAtLogic(page, id, at.x, at.y); // 앞 움직임이 끝난 뒤 잡는다
  const to = slotXYOf(slot);
  await dragTo(page, (await pieceAt(page, id)) as [number, number], await clientOf(page, to.x, to.y));
  await expect.poll(async () => (await piecesOf(page)).find((p) => p.id === id)?.slot).toBe(slot);
  await expectPieceAtLogic(page, id, to.x, to.y);
}

/** 강 밖 낱개 하나(틀의 가장 뒤 칸)를 강의 첫 빈 칸으로 덜어 낸다. 옮긴 id를 돌려준다. */
async function takeOne(page: Page): Promise<string> {
  const ps = await piecesOf(page);
  const used = new Set(ps.map((p) => p.slot));
  const free = Array.from({ length: 9 }, (_, i) => 'rv' + i).find((s) => !used.has(s)) as string;
  const rank = (p: Piece): number => (p.slot?.startsWith('g') === true ? 100 : 0) + Number(p.slot?.slice(1));
  const unit = ps.filter((p) => p.kind === 'unit' && !inRiver(p)).sort((p, q) => rank(q) - rank(p))[0];
  if (unit === undefined) throw new Error('덜어 낼 낱개가 없다');
  await dragToSlot(page, unit.id, free);
  return unit.id;
}

const bubble = (page: Page) => page.locator('[data-testid="bubble"]');
const cards = (page: Page) => page.locator('[data-testid="cards"] .card');
const cardLabeled = (page: Page, label: number) => cards(page).filter({ hasText: new RegExp(`^${label}$`) });
const placeCard = (page: Page, row: 0 | 1, label: number) =>
  page.locator('[data-testid="cards"] .card-row').nth(row).locator('.card').filter({ hasText: new RegExp(`^${label}$`) });
const noWrongMark = async (page: Page) => expect((await page.locator('main').textContent()) ?? '').not.toMatch(/[✕✗✖×]|땡|틀렸/);
const MINUS = '\u2212';

/** b개를 하나씩 강으로 덜어 낸다. 놓을 때마다 말풍선이 그 순간 강 밖의 수(거꾸로 세기)를 보여 주고, 다 덜면 묻는다. */
async function takeAll(page: Page, p: Sub, ask: string): Promise<void> {
  for (let i = 0; i < p.b; i++) {
    await takeOne(page);
    if (i < p.b - 1) await expect(bubble(page)).toHaveText(String(p.a - 1 - i));
  }
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
  await expect(bubble(page)).toContainText(ask);
}

for (const vp of VIEWPORTS) {
  test(`${S1} 정답 경로(${vpName(vp)}): 강으로 b개 끌기(거꾸로 세기) → 카드 → 식, X 표시 없음`, async ({ page, playwright, app }) => {
    test.setTimeout(120_000);
    const api = await playwright.request.newContext({ baseURL: app.origin });
    const id = await makeChild(api);
    const errors = watchErrors(page);
    await openPeek(page, app.origin, id, S1, vp);
    const p = await subOf(page);
    expect(p.kind).toBe('sub');
    await expect(bubble(page)).toContainText('개를 덜어 볼까?');
    const ps = await piecesOf(page);
    expect(ps.filter((x) => x.kind === 'rod')).toHaveLength(Math.floor(p.a / 10));
    expect(ps.filter((x) => x.kind === 'unit').map((x) => x.slot)).toEqual(Array.from({ length: p.a % 10 }, (_, i) => 'f' + i));
    await takeAll(page, p, '몇 개 남았을까?');
    await expect(cards(page)).toHaveCount(3);
    await cardLabeled(page, p.diff).click();
    await expect(bubble(page)).toContainText(`${p.a} ${MINUS} ${p.b} = ${p.diff}`);
    await noWrongMark(page);
    await expect(cards(page)).toHaveCount(0, { timeout: 20_000 });
    await expect.poll(async () => ((await state(page)) as unknown as { result: unknown }).result, { timeout: 20_000 }).toBeNull(); // 다음 문제
    await expect(page.locator('[data-screen="step"][data-mode="peek"]')).toBeVisible();
    expect(errors).toEqual([]);
    await api.dispose();
  });
}

test(`${S1} 오답 경로: 틀린 카드 → X 표시 없이 강 밖의 막대부터 같이 세기 → 다시 고르기`, async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api);
  const errors = watchErrors(page);
  await openPeek(page, app.origin, id, S1);
  const p = await skipUntil(page, (q) => q.a >= 10); // 막대가 있어야 순서(막대 → 낱개)를 볼 수 있다
  await takeAll(page, p, '몇 개 남았을까?');
  const wrong = p.choices.find((c) => c !== p.diff) as number;
  await cardLabeled(page, wrong).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(bubble(page)).toContainText('같이 세어 볼까?');
  await noWrongMark(page);
  // 같이 세기 순서: 강 밖의 막대 → 강 밖의 낱개. 덜어 낸(강의) 낱개는 세지 않는다. 화면 강조의 순서 자체는 단위 시험(T37 riverCore)이 본다.
  const s = (await state(page)) as unknown as { pieces: Piece[]; effects: Array<{ t: string; highlight?: string[] }> };
  const together = s.effects.find((e) => e.t === 'countTogether');
  const outside = s.pieces.filter((x) => !inRiver(x));
  expect(together?.highlight).toEqual([...outside.filter((x) => x.kind === 'rod'), ...outside.filter((x) => x.kind === 'unit')].map((x) => x.id));
  await expect.poll(async () => (await state(page)).phase, { timeout: 25_000 }).toBe('ask');
  await expect(cards(page)).toHaveCount(3);
  await cardLabeled(page, p.diff).click();
  await expect(bubble(page)).toContainText(`${p.a} ${MINUS} ${p.b} = ${p.diff}`);
  await noWrongMark(page);
  expect(errors).toEqual([]);
  await api.dispose();
});

test(`${S1} 강 밖에 놓으면 제자리, 강에서 틀로 되돌리면 말이 없고, 다시 덜면 그 순간 강 밖의 수를 센다. 막대를 눌러도 아무 일 없다`, async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api);
  const errors = watchErrors(page);
  await openPeek(page, app.origin, id, S1, PORTRAIT);
  // 둘을 덜어도 아직 묻지 않고(b ≥ 3), 틀에 낱개가 둘 이상 있는 문제
  const p = await skipUntil(page, (q) => q.a >= 10 && q.b >= 3);
  const last = 'f' + ((p.a % 10) - 1);
  const prev = 'f' + ((p.a % 10) - 2);
  const unit = (await piecesOf(page)).find((x) => x.slot === last) as Piece;
  const unit2 = (await piecesOf(page)).find((x) => x.slot === prev) as Piece;
  // 틀과 강 사이 빈 바닥에 놓으면 원래 칸에 그대로 남는다
  await expectPieceAtLogic(page, unit.id, slotXYOf(last).x, slotXYOf(last).y);
  await dragTo(page, (await pieceAt(page, unit.id)) as [number, number], await clientOf(page, 5.5, 3));
  await page.waitForTimeout(400);
  expect((await piecesOf(page)).find((x) => x.id === unit.id)?.slot).toBe(last);
  await expectPieceAtLogic(page, unit.id, slotXYOf(last).x, slotXYOf(last).y);
  // 둘 덜기 → 거꾸로 세기 a−1, a−2
  await dragToSlot(page, unit.id, 'rv0');
  await expect(bubble(page)).toHaveText(String(p.a - 1));
  await dragToSlot(page, unit2.id, 'rv1');
  await expect(bubble(page)).toHaveText(String(p.a - 2));
  // 둘 다 되돌리기(강 → 틀): 소리·말 없음. 말풍선은 a−2 그대로다
  await dragToSlot(page, unit.id, last);
  await dragToSlot(page, unit2.id, prev);
  await page.waitForTimeout(400);
  await expect(bubble(page)).toHaveText(String(p.a - 2));
  expect((await piecesOf(page)).filter(inRiver)).toHaveLength(0);
  // 다시 하나를 덜면 새로 센다: 그 순간 강 밖의 수 a−1(덜어 낸 누적 횟수가 아니다)
  await dragToSlot(page, unit.id, 'rv2');
  await expect(bubble(page)).toHaveText(String(p.a - 1));
  // 막대는 끌 수도 누를 수도 없다(이 단계에는 막대 풀기가 없다)
  const before = JSON.stringify(await piecesOf(page));
  const rod = (await pieceAt(page, 'r0')) as [number, number];
  await page.mouse.click(rod[0], rod[1]);
  await page.waitForTimeout(400);
  expect(JSON.stringify(await piecesOf(page))).toBe(before);
  expect((await state(page)).phase).toBe('manipulate');
  expect(errors).toEqual([]);
  await api.dispose();
});

test(`${S2} 한 문제(${vpName(PORTRAIT)}): 10칸이 가득 찬 틀에서 b개를 덜고 남은 수를 고르면 "10 − b = 차, 10은 b과/와 차"`, async ({ page, playwright, app }) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api);
  const errors = watchErrors(page);
  await openPeek(page, app.origin, id, S2, PORTRAIT);
  const p = await subOf(page);
  expect(p.a).toBe(10);
  await expect(bubble(page)).toContainText('10개에서');
  expect((await piecesOf(page)).map((x) => x.slot)).toEqual(Array.from({ length: 10 }, (_, i) => 'f' + i));
  await takeAll(page, p, '몇 개 남았을까?');
  await cardLabeled(page, p.diff).click();
  await expect(bubble(page)).toContainText(`10 ${MINUS} ${p.b} = ${p.diff}, 10은 ${p.b}`);
  await noWrongMark(page);
  expect(errors).toEqual([]);
  await api.dispose();
});


for (const vp of VIEWPORTS) {
  test(`${S1} 강 판과 덜어 낸 색(${vpName(vp)}): 강에 놓은 낱개는 틀의 낱개와 다른 옅은 색, 강 칸 둘레에 파란 판이 보인다`, async ({ page, playwright, app }, info) => {
    test.setTimeout(120_000);
    const api = await playwright.request.newContext({ baseURL: app.origin });
    const id = await makeChild(api);
    const errors = watchErrors(page);
    await openPeek(page, app.origin, id, S1, vp);
    // 강에 2개 이상, 틀에 2개 이상 남고, 아직 묻기 전(b−1개만 덜기)인 문제
    const p = await skipUntil(page, (q) => q.b >= 3 && (q.a % 10) - (q.b - 1) >= 2);
    for (let i = 0; i < p.b - 1; i++) await takeOne(page);
    expect((await state(page)).phase).toBe('manipulate');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-river.png` });
    const ps = await piecesOf(page);
    const at = async (xs: Piece[]) => Promise.all(xs.map(async (x) => (await pieceAt(page, x.id)) as [number, number]));
    const taken = ps.filter(inRiver);
    const kept = ps.filter((x) => x.kind === 'unit' && !inRiver(x));
    // 강 판: 마지막 줄 칸 앞쪽 여유의 가운데는 판, 판 앞으로 0.9 더 나간 곳은 배경. toClient는 블록 가운데 높이(0.45)로 비추므로
    // 화면에서는 바닥의 약 0.3칸 뒤쪽 점이 된다: 앞쪽 여유(칸 가장자리 0.5 + 0.6) 안에서 칸 판·블록 앞면을 피하도록 0.95 앞을 고른다.
    const cols = Math.min(p.b, 5);
    const rows = Math.ceil(p.b / 5);
    const midX = 7 + (cols - 1) / 2;
    const bandAt = await clientOf(page, midX, rows - 1 + 0.95);
    const bgAt = await clientOf(page, midX, rows - 1 + 1.1 + 0.9);
    const shot = await pixelsAt(page, [...(await at(taken)), ...(await at(kept)), bandAt, bgAt]);
    const tShot = shot.slice(0, taken.length);
    const kShot = shot.slice(taken.length, taken.length + kept.length);
    const [band, bg] = shot.slice(-2) as [Rgb, Rgb];
    const info2 = JSON.stringify({ tShot, kShot, band, bg });
    const [mt, mk] = [meanRgb(tShot), meanRgb(kShot)];
    for (const x of tShot) expect(rgbDist(x, mt), info2).toBeLessThan(35);
    for (const x of kShot) expect(rgbDist(x, mk), info2).toBeLessThan(35);
    expect(rgbDist(mt, mk), info2).toBeGreaterThan(50); // 덜어 낸 낱개와 틀의 낱개는 다른 색
    expect(mt[0] + mt[1] + mt[2], info2).toBeGreaterThan(mk[0] + mk[1] + mk[2]); // 덜어 낸 쪽이 옅다
    expect(band[2] - band[0], info2).toBeGreaterThan(8); // 판은 파랗다(파랑 &gt; 빨강)
    expect(bg[2] - bg[0], info2).toBeLessThan(0); // 배경은 아니다
    expect(rgbDist(band, bg), info2).toBeGreaterThan(20);
    expect(errors).toEqual([]);
    await api.dispose();
  });
}

for (const vp of VIEWPORTS) {
  test(`${S3} 막대 풀어 빼기(${vpName(vp)}): 낱개가 모자라면 막대를 눌러 낱개 10개가 둘째 틀에 1초 안에 들어오고, 모은 뒤 자리 카드`, async ({ page, playwright, app }, info) => {
    test.setTimeout(150_000);
    const api = await playwright.request.newContext({ baseURL: app.origin });
    const id = await makeChild(api);
    const errors = watchErrors(page);
    await openPeek(page, app.origin, id, S3, vp);
    const p = await skipUntil(page, (q) => q.a >= 21 && q.a <= 29); // 막대 2개 + 낱개가 있는 문제: 풀고 난 뒤 다른 막대 누르기를 본다
    await expect(bubble(page)).toContainText('개를 덜어 볼까?');
    const ones = p.a % 10;
    for (let i = 0; i < ones; i++) {
      await takeOne(page);
      if (i < ones - 1) await expect(bubble(page)).toHaveText(String(p.a - 1 - i));
    }
    await expect(bubble(page)).toContainText('낱개가 모자라네! 막대를 풀어 볼까?');
    const before = await piecesOf(page);
    expect(before.filter((x) => x.kind === 'rod').map((x) => x.id)).toEqual(['r0', 'r1']);

    // 막대를 누르면(막대 강조 중이어도) 낱개 10개가 막대 자리에서 g0…g9로 움직인다. 화면 안에서 프레임마다 시간을 잰다.
    // 움직임은 프레임 시계(프레임 사이 시간, 한 프레임 최대 100ms — renderLoop의 MAX_DT_MS)로 흐른다. 소프트웨어 렌더링에서는
    // 한 프레임이 100ms를 넘기도 해서 벽시계로는 1초를 넘을 수 있다: 그래서 앱과 같은 프레임 시계로 1초 안인지 보고, 벽시계는 기록만 한다.
    const timing = page.evaluate(
      () =>
        new Promise<{ anim: number; wall: number; maxGap: number }>((resolve) => {
          const mb = (window as unknown as { __mb: Mb }).__mb;
          const xy = (slot: string): [number, number] => {
            const i = Number(slot.slice(1));
            return [i % 5, (slot.startsWith('g') ? 2.5 : 0) + Math.floor(i / 5)];
          };
          let t0: number | null = null;
          let prev = 0;
          let anim = 0;
          let maxGap = 0;
          const started = performance.now();
          const tick = (): void => {
            const now = performance.now();
            const us = mb.state().pieces.filter((q) => q.id.startsWith('u'));
            if (t0 !== null) {
              anim += Math.min(100, now - prev);
              maxGap = Math.max(maxGap, now - prev);
            }
            prev = now;
            if (t0 === null && us.length === 10) t0 = now;
            if (t0 !== null) {
              const arrived = us.every((q) => {
                const at = mb.pieceClient(q.id);
                const [x, y] = xy(q.slot as string);
                const want = mb.toClient(x, y);
                return at !== null && want !== null && Math.hypot(at[0] - want[0], at[1] - want[1]) < 2;
              });
              if (arrived) return resolve({ anim, wall: now - t0, maxGap });
            }
            if (now - started > 8000) return resolve({ anim: Infinity, wall: Infinity, maxGap });
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
    const rod = (await pieceAt(page, 'r0')) as [number, number];
    await page.mouse.click(rod[0], rod[1]);
    const ms = await timing;
    info.annotations.push({ type: 'unbundle-ms', description: JSON.stringify(ms) });
    expect(ms.anim, JSON.stringify(ms)).toBeLessThan(1000);
    expect(ms.anim, JSON.stringify(ms)).toBeGreaterThanOrEqual(UNBUNDLE_MS * 0.5); // 순간 이동(움직임 없음)이면 실패한다
    const after = await piecesOf(page);
    expect(after.filter((x) => x.id.startsWith('u')).map((x) => x.slot)).toEqual(Array.from({ length: 10 }, (_, i) => 'g' + i));
    expect(after.some((x) => x.id === 'r0')).toBe(false);
    expect(await pieceAt(page, 'r0')).toBeNull(); // 풀린 막대는 더 그리지 않는다
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-unbundled.png` });

    // 풀 수 없을 때(이미 풀었다) 다른 막대를 눌러도 아무 일 없다
    const r1 = (await pieceAt(page, 'r1')) as [number, number];
    await page.mouse.click(r1[0], r1[1]);
    await page.waitForTimeout(500);
    expect(await piecesOf(page)).toEqual(after);

    // 남은 만큼 덜면 강 밖 낱개를 f0부터 다시 모으고 막대·낱개를 묻는다
    for (let i = ones; i < p.b; i++) await takeOne(page);
    await expect.poll(async () => (await state(page)).phase).toBe('ask');
    await expect(bubble(page)).toContainText('막대가 몇 개, 낱개가 몇 개 남았을까?');
    const left = (await piecesOf(page)).filter((x) => x.kind === 'unit' && !inRiver(x));
    expect(left.map((x) => x.slot).sort()).toEqual(Array.from({ length: p.diff % 10 }, (_, i) => 'f' + i).sort());
    for (const x of left) {
      const at = slotXYOf(x.slot as string);
      await expectPieceAtLogic(page, x.id, at.x, at.y);
    }
    await expect(cards(page)).toHaveCount(6);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-collected.png` });
    await placeCard(page, 0, Math.floor(p.diff / 10)).click();
    await placeCard(page, 1, p.diff % 10).click();
    await expect(bubble(page)).toContainText(`${p.a} ${MINUS} ${p.b} = ${p.diff}`);
    await noWrongMark(page);
    expect(errors).toEqual([]);
    await api.dispose();
  });
}

// ── S4 그림을 식으로(빼기): 그림 칸 하나 + 빗금, "a − b" 카드 ──
interface Eq {
  kind: string;
  op?: string;
  a: number;
  b: number;
  sum: number;
  choices: number[];
  eqChoices: Array<{ a: number; b: number; op?: string }>;
}
const eqOf = async (page: Page): Promise<Eq> => (await state(page)).problem as unknown as Eq;
const eqCard = (page: Page, a: number, b: number, op: '+' | '-') => cards(page).filter({ hasText: new RegExp(`^${a} ${op === '+' ? '\\+' : MINUS} ${b}$`) });
const pictureText = (page: Page, id: string) => page.locator(`[data-testid="picture-text-${id}"]`);
const strikeIds = (page: Page): Promise<string[]> => page.locator('[data-testid="picture"] line[data-strike]').evaluateAll((els) => els.map((e) => e.getAttribute('data-strike') as string));
const borrowsEq = (p: Eq): boolean => p.a % 10 < p.b;

/** 원하는 식이 나올 때까지 "다른 문제"를 누른다. */
async function skipUntilEq(page: Page, ok: (p: Eq) => boolean): Promise<Eq> {
  for (let i = 0; i < 80 && !ok(await eqOf(page)); i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  const p = await eqOf(page);
  expect(ok(p), JSON.stringify(p)).toBe(true);
  return p;
}

for (const vp of VIEWPORTS) {
  test(`${S4} 정답 경로(${vpName(vp)}): 그림 칸 하나에 a개와 빗금 b개, "a ${MINUS} b" 카드 → 칸 아래 식 → 차 카드 → ? 자리에 차, X 표시 없음`, async ({ page, playwright, app }, info) => {
    test.setTimeout(120_000);
    const api = await playwright.request.newContext({ baseURL: app.origin });
    const id = await makeChild(api);
    const errors = watchErrors(page);
    await openPeek(page, app.origin, id, S4, vp);
    const p = await eqOf(page);
    expect(p.kind).toBe('equation');
    expect(p.op).toBe('-');
    const borrow = borrowsEq(p);
    await expect(bubble(page)).toContainText('어떤 식일까?');
    await expect(page.locator('[data-testid="picture"]')).toBeVisible();
    // 그림: 막대(받아내림이면 하나가 풀려 한 개 적다) + 풀린 10 + 낱개, 칸은 그림 칸과 ? 칸 둘
    await expect(page.locator('[data-testid="picture"] rect')).toHaveCount(Math.floor(p.a / 10) - (borrow ? 1 : 0));
    await expect(page.locator('[data-testid="picture"] circle')).toHaveCount((p.a % 10) + (borrow ? 10 : 0));
    await expect(page.locator('[data-testid^="picture-box-"]')).toHaveCount(2);
    await expect(pictureText(page, 'equals')).toHaveText('=');
    await expect(pictureText(page, 'answer')).toHaveText('?');
    await expect(pictureText(page, 'label')).toHaveCount(0);
    // 빗금: 덜어 낼 b개가 옅고 사선이 보인다
    const struck = await strikeIds(page);
    expect(struck).toHaveLength(p.b);
    await expect(page.locator('[data-testid="picture"] g[data-piece] circle[fill-opacity="0.35"]')).toHaveCount(p.b);
    for (const sid of struck) await expect(page.locator(`[data-testid="picture"] line[data-strike="${sid}"]`)).toBeVisible();
    // 배치: 그림 칸 → = → ? 칸이 한 줄로 화면 안에 있다
    const box = async (tid: string) => (await page.locator(`[data-testid="${tid}"]`).boundingBox()) as { x: number; y: number; width: number; height: number };
    const [a, sum, equals] = [await box('picture-box-a'), await box('picture-box-sum'), await box('picture-text-equals')];
    expect(a.y).toBeCloseTo(sum.y, 0);
    expect(a.x + a.width).toBeLessThan(equals.x);
    expect(equals.x + equals.width).toBeLessThan(sum.x);
    expect(sum.x + sum.width).toBeLessThanOrEqual(vp.width);
    expect(a.x).toBeGreaterThanOrEqual(0);
    // 카드: 정답 "a − b" 1장, "a + b" 1장, 모두 U+2212/+ 글자
    await expect(cards(page)).toHaveCount(3);
    await expect(eqCard(page, p.a, p.b, '-')).toHaveCount(1);
    await expect(eqCard(page, p.a, p.b, '+')).toHaveCount(1);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s4-ask-equation.png` });
    await eqCard(page, p.a, p.b, '-').click();
    await expect(bubble(page)).toContainText('몇 개 남았을까?');
    await expect(pictureText(page, 'label')).toHaveText(`${p.a} ${MINUS} ${p.b}`);
    await expect(pictureText(page, 'answer')).toHaveText('?');
    await expect(cards(page)).toHaveCount(3);
    await expect(cards(page).filter({ hasText: new RegExp(`[+${MINUS}]`) })).toHaveCount(0); // 이제는 숫자 카드
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s4-ask-diff.png` });
    await cardLabeled(page, p.sum).click();
    await expect(pictureText(page, 'answer')).toHaveText(String(p.sum));
    await expect(bubble(page)).toContainText(`${p.a} ${MINUS} ${p.b} = ${p.sum}`);
    await noWrongMark(page);
    expect(errors).toEqual([]);
    await api.dispose();
  });
}

for (const vp of VIEWPORTS) {
  test(`${S4} 오답 경로(${vpName(vp)}): 틀린 식은 a 전체를 센 뒤 빗금 b개를 하나부터, 틀린 차는 빗금 없는 것만 센다(X 표시 없음)`, async ({ page, playwright, app }, info) => {
    test.setTimeout(150_000);
    const api = await playwright.request.newContext({ baseURL: app.origin });
    const id = await makeChild(api);
    const errors = watchErrors(page);
    await openPeek(page, app.origin, id, S4, vp);
    const p = await skipUntilEq(page, (q) => borrowsEq(q) && q.a % 10 > 0 && q.b >= 3); // 풀린 10과 낱개가 함께 빗금에 걸리는 문제
    const struck = await strikeIds(page);
    expect(struck).toHaveLength(p.b);
    const ids = (await piecesOf(page)).map((x) => x.id);
    expect(ids).toHaveLength(Math.floor(p.a / 10) - 1 + 10 + (p.a % 10));
    // 틀린 식: "a + b" 카드
    await eqCard(page, p.a, p.b, '+').click();
    await expect.poll(async () => (await state(page)).phase).toBe('helping');
    await expect(bubble(page)).toContainText('같이 세어 볼까?');
    await noWrongMark(page);
    const s1 = (await state(page)) as unknown as { effects: Array<{ t: string; highlight?: string[]; spoken?: string[]; groupStarts?: number[] }> };
    const t1 = s1.effects.find((e) => e.t === 'countTogether');
    expect(t1?.highlight).toEqual([...ids, ...struck]); // a 전체(막대 → 풀린 10 → 낱개) 다음에 빗금 친 b개
    expect(t1?.groupStarts).toEqual([ids.length]);
    expect(t1?.spoken?.slice(ids.length)).toHaveLength(p.b);
    expect(t1?.spoken?.[ids.length]).toBe('하나');
    // 빗금 b개를 세는 동안 강조된 빗금 조각은 또렷한 색(fill-opacity 1), 아직 안 센 빗금 조각은 옅게(0.35)
    const shape = (sid: string) => page.locator(`[data-testid="picture"] g[data-piece="${sid}"] > :is(circle, rect)`).first();
    await expect.poll(() => shape(struck[0] as string).getAttribute('fill-opacity'), { timeout: 40_000, intervals: [30] }).toBe('1');
    expect(await shape(struck[struck.length - 1] as string).getAttribute('fill-opacity')).toBe('0.35');
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s4-wrong-eq.png` });
    await expect.poll(async () => (await state(page)).phase, { timeout: 40_000 }).toBe('ask');
    await expect(cards(page)).toHaveCount(3);
    await eqCard(page, p.a, p.b, '-').click();
    await expect(bubble(page)).toContainText('몇 개 남았을까?');
    // 틀린 차
    const wrong = p.choices.find((c) => c !== p.sum) as number;
    await cardLabeled(page, wrong).click();
    await expect.poll(async () => (await state(page)).phase).toBe('helping');
    await noWrongMark(page);
    const s2 = (await state(page)) as unknown as { effects: Array<{ t: string; highlight?: string[]; groupStarts?: number[] }> };
    const t2 = s2.effects.find((e) => e.t === 'countTogether');
    expect(t2?.highlight).toEqual(ids.filter((x) => !struck.includes(x))); // 빗금 없는 것만
    expect(t2?.highlight).toHaveLength(ids.length - p.b);
    expect(t2?.groupStarts).toBeUndefined();
    await expect.poll(async () => (await state(page)).phase, { timeout: 40_000 }).toBe('ask');
    await cardLabeled(page, p.sum).click();
    await expect(bubble(page)).toContainText(`${p.a} ${MINUS} ${p.b} = ${p.sum}`);
    await noWrongMark(page);
    expect(errors).toEqual([]);
    await api.dispose();
  });
}
