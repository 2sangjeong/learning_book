import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test as base } from '@playwright/test';
import { makeQuickContent } from '../../scripts/make-quick-content.js';
import { loadContentFile } from '../../src/content/loader.js';
import { COLORS } from '../../src/client/view3d/blocks.js';
import { pileHome, plateCenter, plateSlots, plateView, REF_CENTER } from '../../src/logic/activities/plateCore.js';
import { REAL_CONTENT } from '../fixtures/paths.js';
import { clientOf, dragTo, expectPieceAtLogic, makeChild, openPeek, pieceAt, pixelsAt, plateSlotXY, type Rgb, rgbDist, startFrameProbe, state, stopFrameProbe, watchErrors } from './helpers.js';
import { type App, startApp } from './server.js';

// 4권 곱하기 산 1–4단계의 실제 화면 시험(T47). 4권은 아직 지도에 없으므로(available:false) 미리 하기 주소로 연다(진도에 세지 않는다).
// 접시 원판(찬 접시는 색만 바뀜, 새 접시가 나타남), 몇씩 몇 묶음의 칸 숨김과 "다 했어요", 접시 단위 강조, 파란 기준 접시를 본다.
const S1 = 'math.b4.s1';
const S2 = 'math.b4.s2';
const S3 = 'math.b4.s3';
const S4 = 'math.b4.s4';
const S5 = 'math.b4.s5';
const TIMES = '\u00d7'; // "×": 4권 5단계에서만 보인다(K24)
const SHOTS = '.e2e-shots/m8';
const LANDSCAPE = { width: 1180, height: 820 };
const PORTRAIT = { width: 820, height: 1180 };
const VIEWPORTS = [LANDSCAPE, PORTRAIT];
/** 센 접시 색(COLORS.counted)과의 거리 한계(5×5 평균·그늘을 감안, 기존 픽셀 시험의 12~35 기준보다 넉넉히) */
const COUNTED_NEAR = 45;
/** 좁은 세로 화면(휴대폰): 4권 5단계 두 줄 카드가 화면 폭 안에 드는지만 더 본다(M8.1 검토) */
const NARROW = { width: 390, height: 844 };
const vpName = (vp: { width: number; height: number }): string => `${vp.width}x${vp.height}`;

let quickFile = '';
let tmpDir = '';
base.beforeAll(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'mb-groups-'));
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

interface G {
  kind: string;
  k: number;
  m: number;
  n: number;
  choices: number[];
}
interface Piece {
  id: string;
  kind: string;
  slot: string | null;
  home: { x: number; y: number };
  fixed: boolean;
}
interface GState {
  phase: string;
  problem: G;
  pieces: Piece[];
  counted?: number[];
  warned?: boolean;
  effects: Array<{ t: string; highlight?: string[]; spoken?: string[]; groupStarts?: number[] }>;
}
const gs = async (page: Page): Promise<GState> => (await state(page)) as unknown as GState;
const bubble = (page: Page) => page.locator('[data-testid="bubble"]');
const cards = (page: Page) => page.locator('[data-testid="cards"] .card');
const cardLabeled = (page: Page, label: number) => cards(page).filter({ hasText: new RegExp(`^${label}$`) });
const submit = (page: Page) => page.locator('[data-testid="submit"]');
const noWrongMark = async (page: Page) => expect((await page.locator('main').textContent()) ?? '').not.toMatch(/[✕✗✖×]|땡|틀렸/);

/** 원하는 문제가 나올 때까지 "다른 문제"를 누른다. */
async function skipUntil(page: Page, ok: (p: G) => boolean): Promise<G> {
  for (let i = 0; i < 80 && !ok((await gs(page)).problem); i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  const p = (await gs(page)).problem;
  expect(ok(p), JSON.stringify(p)).toBe(true);
  return p;
}

/** 조각을 접시 칸으로 끌어 놓는다: 앞 움직임이 끝나 제자리(칸 또는 더미 자리)에 선 뒤 잡고, 규칙이 그 칸에 놓을 때까지 기다린다. */
async function dragToSlot(page: Page, id: string, slot: string, cells: number): Promise<void> {
  const p = (await gs(page)).pieces.find((x) => x.id === id) as Piece;
  const at = p.slot === null ? p.home : plateSlotXY(p.slot, cells);
  await expectPieceAtLogic(page, id, at.x, at.y);
  const to = plateSlotXY(slot, cells);
  await dragTo(page, (await pieceAt(page, id)) as [number, number], await clientOf(page, to.x, to.y));
  await expect.poll(async () => (await gs(page)).pieces.find((x) => x.id === id)?.slot).toBe(slot);
}

/** 더미의 첫 낱개를 칸에 놓는다. 놓은 조각 id를 돌려준다. */
async function fillSlot(page: Page, slot: string, cells: number): Promise<string> {
  const piece = (await gs(page)).pieces.find((x) => x.slot === null && !x.fixed);
  if (piece === undefined) throw new Error('더미에 낱개가 없다');
  await dragToSlot(page, piece.id, slot, cells);
  return piece.id;
}

/** 접시 i..: k개씩 채운다 */
async function fillPlates(page: Page, plates: number[], k: number, cells: number): Promise<void> {
  for (const i of plates) for (let j = 0; j < k; j++) await fillSlot(page, `p${i}s${j}`, cells);
}

/** 로직 자리들의 화면 색(5×5 평균) */
async function colorsAt(page: Page, pts: Array<{ x: number; y: number }>): Promise<Rgb[]> {
  return pixelsAt(page, await Promise.all(pts.map((p) => clientOf(page, p.x, p.y))));
}
/** 파랑 / 빨강 비율: 찬 접시(진한 베이지)는 빈 접시보다 낮다. 그늘이 져도 비율은 거의 그대로다. */
const blueRatio = (c: Rgb): number => c[2] / Math.max(1, c[0]);
/** 원판에서 칸·블록을 피한 왼쪽 옆 자리(toClient가 블록 높이로 비춰도 원판 안에 든다). 화면 가운데에서 먼 왼쪽 끝 접시는 바깥으로 밀리므로 discFront를 쓴다. */
const discSide = (center: { x: number; y: number }, cells: number): { x: number; y: number } => ({
  x: center.x - (plateView('side', center, cells, 'open', true).radius - 0.35),
  y: center.y,
});
/** 원판의 앞쪽 끝 자리: toClient는 블록 높이로 비추므로 바닥에서는 조금 뒤쪽(칸과 원판 가장자리 사이)이 된다. 앞에 더미가 없는 접시에만 쓴다. */
const discFront = (center: { x: number; y: number }, cells: number): { x: number; y: number } => ({
  x: center.x,
  y: center.y + plateView('front', center, cells, 'open', true).radius - 0.05,
});

for (const vp of VIEWPORTS) {
  test(`${S1} 정답 경로(${vpName(vp)}): 더미 → 접시 채우기, 찬 접시는 색만 바뀌고 고정되며 다음 접시가 나타난다, 카드 → 식`, async ({ page, playwright, app }, info) => {
    test.setTimeout(180_000);
    const api = await playwright.request.newContext({ baseURL: app.origin });
    const id = await makeChild(api);
    const errors = watchErrors(page);
    await openPeek(page, app.origin, id, S1, vp);
    const p = await skipUntil(page, (q) => q.kind === 'groups' && q.n <= 9);
    const { k, m, n } = p;
    await expect(bubble(page)).toContainText(`${n}개를 ${k}개씩 담아 볼까?`);
    await expect(submit(page)).toBeHidden();
    expect((await gs(page)).pieces.filter((x) => x.slot === null)).toHaveLength(n);
    // 접시 0을 채우기 전: 접시 0 원판(빈 접시 색), 접시 1 자리는 아직 배경
    const side0 = discSide(plateCenter(0), k);
    const mid1 = plateCenter(1);
    await page.waitForTimeout(300);
    const [open0, bg1] = (await colorsAt(page, [side0, mid1])) as [Rgb, Rgb];
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s1-start.png` });
    await fillPlates(page, [0], k, k);
    await expect.poll(async () => (await gs(page)).pieces.filter((x) => x.fixed).length).toBe(k); // 찬 접시의 블록은 고정된다
    await page.waitForTimeout(300);
    const [done0, shown1] = (await colorsAt(page, [side0, mid1])) as [Rgb, Rgb];
    const seen = JSON.stringify({ open0, done0, bg1, shown1 });
    expect(blueRatio(done0), seen).toBeLessThan(blueRatio(open0) - 0.04); // 같은 문제 안에서 원판 색이 바뀌었다(찬 접시)
    expect(rgbDist(shown1, bg1), seen).toBeGreaterThan(12); // 다음 접시(원판·칸)가 나타났다
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s1-done-plate.png` });
    // 찬 접시의 블록은 끌어도 움직이지 않는다
    const locked = (await gs(page)).pieces.find((x) => x.slot === 'p0s0') as Piece;
    const lockedAt = plateSlotXY('p0s0', k);
    await dragTo(page, (await pieceAt(page, locked.id)) as [number, number], await clientOf(page, pileHome(20).x, pileHome(20).y));
    await page.waitForTimeout(400);
    expect((await gs(page)).pieces.find((x) => x.id === locked.id)?.slot).toBe('p0s0');
    await expectPieceAtLogic(page, locked.id, lockedAt.x, lockedAt.y);
    // 나머지 접시를 채우면 묻는다
    await fillPlates(page, Array.from({ length: m - 1 }, (_, i) => i + 1), k, k);
    await expect.poll(async () => (await gs(page)).phase).toBe('ask');
    await expect(bubble(page)).toContainText(`${k}개씩 몇 묶음일까?`);
    await expect(cards(page)).toHaveCount(3);
    await expect(submit(page)).toBeHidden();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s1-full.png` });
    await cardLabeled(page, m).click();
    await expect(bubble(page)).toContainText(`${n}개는 ${k}개씩 ${m}묶음`);
    await noWrongMark(page);
    expect(errors).toEqual([]);
    await api.dispose();
  });
}

test(`${S2} 접시 뛰어 세기(${vpName(LANDSCAPE)}): 아무 순서로 눌러도 누른 순서대로 누적 합, 원판 가장자리를 눌러도 그 접시를 센다, 같은 접시 두 번은 한 번만, 카드 → 식`, async ({ page, playwright, app }, info) => {
  test.setTimeout(150_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api);
  const errors = watchErrors(page);
  await openPeek(page, app.origin, id, S2, LANDSCAPE);
  const p = await skipUntil(page, (q) => q.k !== 10 && q.m >= 3);
  const { k, m, n } = p;
  await expect(bubble(page)).toContainText(`${k}씩 뛰어 세어 볼까?`);
  await expect(submit(page)).toBeHidden();
  const tapPlate = async (g: number): Promise<void> => {
    const at = (await pieceAt(page, `g${g}u0`)) as [number, number];
    await page.mouse.click(at[0], at[1]);
  };
  /** 원판 안이지만 블록에서 먼 곳(접시 중심에서 +y로 반지름의 0.9배, 원판 테두리 가까이)을 누른다[최종 검토: 원판 어디를 눌러도 센다]. */
  const tapRim = async (g: number): Promise<void> => {
    const disc = plateView('rim', plateCenter(g), k, 'done', true);
    const rim = { x: disc.center.x, y: disc.center.y + 0.9 * disc.radius };
    const nearestBlock = Math.min(...plateSlots(g, k).map((s) => Math.hypot(s.center.x - rim.x, s.center.y - rim.y)));
    expect(nearestBlock).toBeGreaterThan(1.2); // 블록 잡기 반경(0.75칸 또는 44px)보다 멀다: 블록 누르기가 아니라 원판 누르기다
    const [x, y] = await clientOf(page, rim.x, rim.y);
    await page.mouse.click(x, y);
  };
  const order = [m - 1, 0, ...Array.from({ length: m - 2 }, (_, i) => i + 1)];
  await tapRim(order[0] as number);
  await expect.poll(async () => (await gs(page)).counted).toEqual([order[0]]);
  await expect(bubble(page)).toHaveText(String(k));
  await tapPlate(order[0] as number); // 센 접시를 다시 눌러도 아무 일 없다
  await page.waitForTimeout(400);
  expect((await gs(page)).counted).toEqual([order[0]]);
  for (let i = 1; i < m; i++) {
    await tapPlate(order[i] as number);
    await expect.poll(async () => (await gs(page)).counted).toEqual(order.slice(0, i + 1));
    if (i < m - 1) await expect(bubble(page)).toHaveText(String(k * (i + 1)));
  }
  await expect.poll(async () => (await gs(page)).phase).toBe('ask');
  await expect(bubble(page)).toContainText('모두 몇 개일까?');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(LANDSCAPE)}-s2-plates.png` });
  await cardLabeled(page, n).click();
  await expect(bubble(page)).toContainText(`${k}씩 ${m}묶음은 ${n}`);
  await noWrongMark(page);
  expect(errors).toEqual([]);
  await api.dispose();
});

test(`${S2} 센 접시 색(${vpName(LANDSCAPE)}): 센 접시는 살구색(COLORS.counted)으로 남고, 다음 접시를 센 뒤에도 앞 접시는 그대로, 안 센 접시는 아직 아니다`, async ({ page, playwright, app }, info) => {
  test.setTimeout(120_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api);
  const errors = watchErrors(page);
  await openPeek(page, app.origin, id, S2, LANDSCAPE);
  const p = await skipUntil(page, (q) => q.k !== 10 && q.m >= 3);
  const { k } = p;
  const hex = COLORS.counted;
  const apricot: Rgb = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  /** 블록·그림자를 피한 원판 앞쪽 자리(블록에서 먼 곳이라 5×5 평균이 원판 색만 담는다) */
  const side = (g: number): { x: number; y: number } => {
    const disc = plateView('rim', plateCenter(g), k, 'done', true);
    return { x: disc.center.x, y: disc.center.y + 0.75 * disc.radius };
  };
  const tapPlate = async (g: number): Promise<void> => {
    const at = (await pieceAt(page, `g${g}u0`)) as [number, number];
    await page.mouse.click(at[0], at[1]);
  };
  await page.waitForTimeout(300);
  const [open0, open1] = (await colorsAt(page, [side(0), side(1)])) as [Rgb, Rgb];
  await tapPlate(0);
  await expect.poll(async () => (await gs(page)).counted).toEqual([0]);
  await page.waitForTimeout(400); // 강조(노랑)가 지나고 센 색만 남는다
  const [counted0, still1] = (await colorsAt(page, [side(0), side(1)])) as [Rgb, Rgb];
  const seen = JSON.stringify({ apricot, open0, counted0, open1, still1 });
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(LANDSCAPE)}-s2-counted-one.png` });
  expect(rgbDist(counted0, apricot), seen).toBeLessThan(rgbDist(open0, apricot) - 30); // 센 접시가 살구색 쪽으로 옮겨 갔다
  expect(rgbDist(counted0, apricot), seen).toBeLessThan(COUNTED_NEAR);
  expect(rgbDist(still1, open1), seen).toBeLessThan(15); // 아직 안 센 접시는 그대로
  await tapPlate(1);
  await expect.poll(async () => (await gs(page)).counted).toEqual([0, 1]);
  await page.waitForTimeout(400);
  const [after0, counted1] = (await colorsAt(page, [side(0), side(1)])) as [Rgb, Rgb];
  const seen2 = JSON.stringify({ apricot, counted0, after0, counted1 });
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(LANDSCAPE)}-s2-counted-two.png` });
  expect(rgbDist(after0, apricot), seen2).toBeLessThan(COUNTED_NEAR); // 앞 접시는 센 뒤에도 살구색
  expect(rgbDist(after0, counted0), seen2).toBeLessThan(15);
  expect(rgbDist(counted1, apricot), seen2).toBeLessThan(COUNTED_NEAR); // 방금 센 접시도 살구색
  expect(errors).toEqual([]);
  await api.dispose();
});

test(`${S2} 10씩 막대 뛰어 세기(${vpName(PORTRAIT)}): 막대를 눌러 열, 스물, 서른 → 카드`, async ({ page, playwright, app }, info) => {
  test.setTimeout(150_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api);
  const errors = watchErrors(page);
  await openPeek(page, app.origin, id, S2, PORTRAIT);
  const p = await skipUntil(page, (q) => q.k === 10);
  const order = Array.from({ length: p.m }, (_, i) => p.m - 1 - i); // 뒤에서부터
  for (const [i, g] of order.entries()) {
    const at = (await pieceAt(page, `r${g}`)) as [number, number];
    await page.mouse.click(at[0], at[1]);
    await expect.poll(async () => (await gs(page)).counted).toEqual(order.slice(0, i + 1));
  }
  await expect.poll(async () => (await gs(page)).phase).toBe('ask');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(PORTRAIT)}-s2-rods.png` });
  await cardLabeled(page, p.n).click();
  await expect(bubble(page)).toContainText(`10씩 ${p.m}묶음은 ${p.n}`);
  expect(errors).toEqual([]);
  await api.dispose();
});

for (const vp of VIEWPORTS) {
  test(`${S3} 정답 경로(${vpName(vp)}): 칸 없는 접시 5개와 "다 했어요", 맞게 만들면 합 카드 → 반복 덧셈 식`, async ({ page, playwright, app }, info) => {
    test.setTimeout(180_000);
    const api = await playwright.request.newContext({ baseURL: app.origin });
    const id = await makeChild(api);
    const errors = watchErrors(page);
    await openPeek(page, app.origin, id, S3, vp);
    const p = await skipUntil(page, (q) => q.kind === 'groups' && q.n <= 9);
    const { k, m, n } = p;
    await expect(bubble(page)).toContainText(`${k}개씩 ${m}묶음을 만들어 볼까?`);
    await expect(submit(page)).toBeVisible();
    expect((await gs(page)).pieces).toHaveLength(n + 3);
    // 칸 판을 그리지 않는다: 빈 접시 한가운데(칸 자리)는 원판 색이다
    await page.waitForTimeout(300);
    const [mid, side] = (await colorsAt(page, [plateCenter(2), discSide(plateCenter(2), 9)])) as [Rgb, Rgb];
    expect(rgbDist(mid, side), JSON.stringify({ mid, side })).toBeLessThan(12);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s3-open.png` });
    await fillPlates(page, Array.from({ length: m }, (_, i) => i), k, 9);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s3-built.png` });
    await submit(page).click();
    await expect.poll(async () => (await gs(page)).phase).toBe('ask');
    await expect(bubble(page)).toContainText('모두 몇 개일까?');
    await expect(submit(page)).toBeHidden();
    await expect(cards(page)).toHaveCount(3);
    await cardLabeled(page, n).click();
    await expect(bubble(page)).toContainText(`${Array.from({ length: m }, () => k).join(' + ')} = ${n}`);
    await noWrongMark(page);
    expect(errors).toEqual([]);
    await api.dispose();
  });
}

test(`${S3} 틀린 "다 했어요"(${vpName(LANDSCAPE)}): X 없이 접시마다 하나부터 세고 접시를 강조하며 묶음을 센 뒤, 블록은 그대로 만들기로 돌아온다`, async ({ page, playwright, app }, info) => {
  test.setTimeout(180_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api);
  const errors = watchErrors(page);
  await openPeek(page, app.origin, id, S3, LANDSCAPE);
  const p = await skipUntil(page, (q) => q.kind === 'groups' && q.n <= 9);
  const { k, m } = p;
  await fillPlates(page, Array.from({ length: m }, (_, i) => i), k, 9);
  await fillSlot(page, `p${m - 1}s${k}`, 9); // 마지막 접시에 하나 더: k+1개
  const before = (await gs(page)).pieces.map((x) => x.slot);
  // 같이 세기의 강조를 그릴 때마다 읽는다: 접시 0의 첫 블록과 마지막 블록. 강조 색(0xf6dc8a)은 낱개 색(0xe9b949)보다 파랑이 훨씬 많다.
  const blocks0 = [plateSlotXY('p0s0', 9), plateSlotXY(`p0s${k - 1}`, 9)];
  const blueGain = ((COLORS.highlight & 0xff) - (COLORS.unit & 0xff)) / 2;
  await startFrameProbe(page, await Promise.all(blocks0.map((b) => clientOf(page, b.x, b.y))), blueGain);
  await submit(page).click();
  await expect.poll(async () => (await gs(page)).phase).toBe('helping');
  await expect(bubble(page)).toContainText('같이 세어 볼까?');
  await expect(submit(page)).toBeHidden();
  await noWrongMark(page);
  const s = await gs(page);
  const together = s.effects.filter((e) => e.t === 'countTogether');
  expect(together).toHaveLength(2);
  expect(together[0]?.groupStarts).toEqual(Array.from({ length: m - 1 }, (_, i) => k * (i + 1)));
  expect(together[1]?.highlight).toEqual(Array.from({ length: m }, (_, i) => `plate:${i}`));
  await expect.poll(async () => (await gs(page)).phase, { timeout: 40_000 }).toBe('manipulate');
  // 낱개 세기는 블록을 하나씩, 접시 세기(plate:0)는 접시 0의 블록을 한꺼번에 강조했다
  const { frames, snap } = await stopFrameProbe(page);
  const minBlue = blocks0.map((_, i) => Math.min(...frames.map((f) => (f[i] as number[])[2] as number)));
  const raised = (f: number[][]): boolean[] => f.map((c, i) => (c[2] as number) - (minBlue[i] as number) > blueGain);
  const seen = JSON.stringify({ frames: frames.length, minBlue, both: frames.filter((f) => raised(f).every(Boolean)).length, firstOnly: frames.filter((f) => raised(f)[0] === true && raised(f)[1] === false).length });
  expect(frames.filter((f) => raised(f)[0] === true && raised(f)[1] === false).length, seen).toBeGreaterThan(0);
  expect(frames.filter((f) => raised(f).every(Boolean)).length, seen).toBeGreaterThan(0);
  expect(snap, seen).not.toBeNull();
  writeFileSync(`${SHOTS}/${info.project.name}-${vpName(LANDSCAPE)}-s3-help-plate.png`, Buffer.from((snap as string).split(',')[1] as string, 'base64'));
  info.annotations.push({ type: 'plate-highlight', description: seen });
  await expect(bubble(page)).toContainText(`${k}개씩 ${m}묶음을 만들어 볼까?`); // intro를 다시 말한다
  await expect(submit(page)).toBeVisible();
  expect((await gs(page)).pieces.map((x) => x.slot)).toEqual(before); // 블록은 그대로
  await noWrongMark(page);
  expect(errors).toEqual([]);
  await api.dispose();
});

for (const vp of VIEWPORTS) {
  test(`${S4} 몇의 몇 배(${vpName(vp)}): 파란 기준 접시, 덜 찬 접시가 있으면 "접시를 꽉 채워 볼까?", 옮겨 채우면 카드 → 식`, async ({ page, playwright, app }, info) => {
    test.setTimeout(150_000);
    const api = await playwright.request.newContext({ baseURL: app.origin });
    const id = await makeChild(api);
    const errors = watchErrors(page);
    await openPeek(page, app.origin, id, S4, vp);
    const p = await skipUntil(page, (q) => q.k === 2 && q.m <= 4); // k=2·m 2..4: 5문제 중 하나꼴이라 넘기기 80번 안에 나온다
    await expect(bubble(page)).toContainText('파란 접시만큼씩 담아 볼까?');
    await expect(submit(page)).toBeHidden();
    // 기준 접시: 고정 블록 k개, 원판은 파랗고 빈 접시는 아니다
    expect((await gs(page)).pieces.filter((x) => x.slot?.startsWith('ref') === true && x.fixed)).toHaveLength(p.k);
    await page.waitForTimeout(300);
    const [ref, open] = (await colorsAt(page, [discFront(REF_CENTER, 2), discFront(plateCenter(2), 2)])) as [Rgb, Rgb];
    const seen = JSON.stringify({ ref, open });
    expect(ref[2] - ref[0], seen).toBeGreaterThan(8);
    expect(open[2] - open[0], seen).toBeLessThan(0);
    // 앞 m−1접시를 채우고 남은 2개를 두 접시에 1·1로 나눠 담으면 더미가 비어도 묻지 않는다
    const lastFull = p.m - 1;
    await fillPlates(page, Array.from({ length: lastFull }, (_, i) => i), 2, 2);
    await fillSlot(page, `p${lastFull}s0`, 2);
    const last = await fillSlot(page, `p${lastFull + 1}s0`, 2);
    await expect(bubble(page)).toContainText('접시를 꽉 채워 볼까?');
    expect((await gs(page)).phase).toBe('manipulate');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s4-partial.png` });
    // 덜 찬 접시의 블록은 옮길 수 있다: 채우면 묻는다
    await dragToSlot(page, last, `p${lastFull}s1`, 2);
    await expect.poll(async () => (await gs(page)).phase).toBe('ask');
    await expect(bubble(page)).toContainText(`${p.k}의 몇 배일까?`);
    await expect(bubble(page)).toContainText(String(p.n));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s4-full.png` });
    await cardLabeled(page, p.m).click();
    await expect(bubble(page)).toContainText(`${p.k}의 ${p.m}배`);
    await noWrongMark(page);
    expect(errors).toEqual([]);
    await api.dispose();
  });
}

// ── S5 그림을 식으로(곱하기): 접시 m개에 점 k개. "□개씩 □묶음" 두 줄 카드로 k·m을 고르고, 맞히면 "k × m은/는 얼마일까?"(M8.1 §1.3). "×"는 이 단계에서만 보인다(K24) ──
interface Eq {
  kind: string;
  op?: string;
  a: number;
  b: number;
  sum: number;
  choices: number[];
  eqChoices: Array<{ a: number; b: number; op?: string }>;
  eachChoices?: number[];
  groupChoices?: number[];
}
const eqOf = async (page: Page): Promise<Eq> => (await state(page)).problem as unknown as Eq;
const cardRow = (page: Page, row: 0 | 1) => page.locator('[data-testid="cards"] .card-row').nth(row);
const rowCard = (page: Page, row: 0 | 1, label: number) => cardRow(page, row).locator('.card').filter({ hasText: new RegExp(`^${label}$`) });
const pictureText = (page: Page, id: string) => page.locator(`[data-testid="picture-text-${id}"]`);
/** S5는 "×"가 정상이므로 X 표시·땡만 본다(noWrongMark의 정규식은 ×를 막는다). */
const noWrongMarkTimes = async (page: Page) => expect((await page.locator('main').textContent()) ?? '').not.toMatch(/[✕✗✖]|땡|틀렸/);
const bbox = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox()) as { x: number; y: number; width: number; height: number };
const repeatedSum = (a: number, b: number): string => Array.from({ length: b }, () => String(a)).join(' + ');
/** 두 줄 카드(윗줄 [2..5] 개씩, 아랫줄 [2..5] 묶음): 글자가 카드 뒤, 카드에 "×"가 없다 */
async function expectGroupsOfCards(page: Page, p: Eq): Promise<void> {
  await expect(page.locator('[data-testid="cards"] .card-row')).toHaveCount(2);
  for (const [row, values, label] of [[0, p.eachChoices, '개씩'], [1, p.groupChoices, '묶음']] as const) {
    await expect(cardRow(page, row).locator('.card')).toHaveText((values ?? []).map(String));
    await expect(cardRow(page, row).locator(':scope > *').last()).toHaveText(label); // 글자는 카드 뒤
    await expect(cardRow(page, row).locator(':scope > *').first()).toHaveClass(/(^|\s)card(\s|$)/); // 줄 맨 앞은 카드(글자 아님)
  }
  await expect(cards(page).filter({ hasText: new RegExp(TIMES) })).toHaveCount(0);
}

/** 두 줄 카드가 화면 폭 안에 든다: 줄마다, 카드·뒤 글자마다 테두리 상자가 [0, width] 안. 카드는 누르기 쉬운 크기(56px 이상) */
async function expectRowsInside(page: Page, width: number): Promise<void> {
  const rows = page.locator('[data-testid="cards"] .card-row');
  await expect(rows).toHaveCount(2);
  for (const row of [rows.nth(0), rows.nth(1)]) {
    const boxes = [await row.boundingBox(), ...(await Promise.all((await row.locator(':scope > *').all()).map((el) => el.boundingBox())))];
    expect(boxes).toHaveLength(6); // 줄 + 카드 4장 + 글자
    for (const bx of boxes) {
      expect(bx, 'boundingBox').not.toBeNull();
      const r = bx as { x: number; y: number; width: number; height: number };
      expect(r.x, JSON.stringify(r)).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width, JSON.stringify(r)).toBeLessThanOrEqual(width);
    }
    for (const c of await row.locator('.card').all()) {
      const r = (await c.boundingBox()) as { width: number; height: number };
      expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(56);
    }
  }
}

async function skipUntilEq(page: Page, ok: (p: Eq) => boolean): Promise<Eq> {
  for (let i = 0; i < 150 && !ok(await eqOf(page)); i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  const p = await eqOf(page);
  expect(ok(p), JSON.stringify(p)).toBe(true);
  return p;
}

for (const vp of [...VIEWPORTS, NARROW]) {
  test(`${S5} 정답 경로(${vpName(vp)}): 접시 m개에 점 k개, "□개씩 □묶음" 두 줄 카드(한 줄만 고르면 답이 안 나간다) → 칸 아래 "k ${TIMES} m"·"k ${TIMES} m은/는 얼마일까?" → 곱 카드 → "k × m = n, k + … = n", X 표시 없음`, async ({ page, playwright, app }, info) => {
    test.setTimeout(150_000);
    const api = await playwright.request.newContext({ baseURL: app.origin });
    const id = await makeChild(api);
    const errors = watchErrors(page);
    await openPeek(page, app.origin, id, S5, vp);
    const wide = vp.width < vp.height; // 가장 넓은 그림(5접시 × 5개)이 세로 화면(820·390) 안에 드는지 본다
    const p = wide ? await skipUntilEq(page, (q) => q.a === 5 && q.b === 5) : await skipUntilEq(page, (q) => q.a !== q.b);
    expect(p.kind).toBe('equation');
    expect(p.op).toBe('x');
    expect(p.sum).toBe(p.a * p.b);
    expect(p.eachChoices).toEqual([2, 3, 4, 5]);
    expect(p.groupChoices).toEqual([2, 3, 4, 5]);
    await expect(bubble(page)).toContainText('몇 개씩 몇 묶음일까?');
    // 그림: 접시 칸 b개 + 합 칸, 칸마다 점 a개(원), 막대는 없다
    await expect(page.locator('[data-testid="picture"]')).toBeVisible();
    await expect(page.locator('[data-testid^="picture-box-"]')).toHaveCount(p.b + 1);
    await expect(page.locator('[data-testid="picture"] circle')).toHaveCount(p.a * p.b);
    await expect(page.locator('[data-testid="picture"] rect')).toHaveCount(0);
    for (let i = 0; i < p.b; i++) await expect(page.locator(`[data-testid="picture"] g[data-piece^="p${i}u"]`)).toHaveCount(p.a);
    await expect(pictureText(page, 'equals')).toHaveText('=');
    await expect(pictureText(page, 'answer')).toHaveText('?');
    await expect(pictureText(page, 'label')).toHaveCount(0);
    // 배치: 접시들이 한 줄로 왼쪽에서 오른쪽, 접시 사이 간격 ≥ 점 간격의 2배, 합 칸까지 화면 안에 있다
    const plate = (i: number) => bbox(page, `[data-testid="picture-box-p${i}"]`);
    const first = await plate(0);
    for (let i = 1; i < p.b; i++) {
      const prev = await plate(i - 1);
      const cur = await plate(i);
      expect(cur.y).toBeCloseTo(first.y, 0);
      expect(cur.x).toBeGreaterThan(prev.x + prev.width);
    }
    const d0 = await bbox(page, '[data-testid="picture"] g[data-piece="p0u0"] circle');
    const d1 = await bbox(page, '[data-testid="picture"] g[data-piece="p0u1"] circle');
    const pitch = Math.abs(d1.x - d0.x) || Math.abs(d1.y - d0.y);
    const gap = (await plate(1)).x - (first.x + first.width);
    expect(gap).toBeGreaterThanOrEqual(pitch * 2 * 0.98);
    const sum = await bbox(page, '[data-testid="picture-box-sum"]');
    const equals = await bbox(page, '[data-testid="picture-text-equals"]');
    const last = await plate(p.b - 1);
    expect(last.x + last.width).toBeLessThan(equals.x);
    expect(equals.x + equals.width).toBeLessThan(sum.x);
    expect(sum.x + sum.width).toBeLessThanOrEqual(vp.width);
    expect(first.x).toBeGreaterThanOrEqual(0);
    // 카드: 두 줄, 줄마다 [2][3][4][5], 글자는 카드 뒤("개씩"·"묶음")
    await expectGroupsOfCards(page, p);
    await expectRowsInside(page, vp.width);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s5-ask-groups-of.png` });
    // 윗줄만 고르면 답이 나가지 않는다(고른 카드만 표시)
    await rowCard(page, 0, p.a).click();
    await expect(rowCard(page, 0, p.a)).toHaveClass(/selected/);
    await expect(cardRow(page, 0).locator('.card.selected')).toHaveCount(1);
    await page.waitForTimeout(800);
    const one = await state(page);
    expect([one.phase, (one as unknown as { askStage: string }).askStage]).toEqual(['ask', 'equation']);
    await expect(pictureText(page, 'label')).toHaveCount(0);
    await expect(cardRow(page, 1).locator('.card.selected')).toHaveCount(0);
    // 아랫줄을 고르면 답 { a, b, op: 'x' }: 칸 아래 "a × b", "a × b은/는 얼마일까?", 곱 카드 3장
    await rowCard(page, 1, p.b).click();
    await expect(bubble(page)).toContainText(`${p.a} ${TIMES} ${p.b}`);
    await expect(bubble(page)).toContainText('얼마일까?');
    await expect(pictureText(page, 'label')).toHaveText(`${p.a} ${TIMES} ${p.b}`);
    await expect(pictureText(page, 'answer')).toHaveText('?');
    await expect(cards(page)).toHaveCount(3);
    await expect(page.locator('[data-testid="cards"] .card-row')).toHaveCount(0);
    await expect(cards(page).filter({ hasText: new RegExp(TIMES) })).toHaveCount(0); // 이제는 숫자 카드
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(vp)}-s5-ask-product.png` });
    await cardLabeled(page, p.sum).click();
    await expect(pictureText(page, 'answer')).toHaveText(String(p.sum));
    await expect(bubble(page)).toContainText(`${p.a} ${TIMES} ${p.b} = ${p.sum}, ${repeatedSum(p.a, p.b)} = ${p.sum}`);
    await noWrongMarkTimes(page);
    expect(errors).toEqual([]);
    await api.dispose();
  });
}

test(`${S5} 오답 경로(${vpName(LANDSCAPE)}): 두 수를 바꿔 고르면 X 없이 첫 접시 점을 하나부터 세고 접시를 "한 묶음…"으로 센다(접시 칸만 강조), 도움 뒤 카드 표시가 지워진다. 틀린 곱은 점을 누적으로 센다`, async ({ page, playwright, app }, info) => {
  test.setTimeout(180_000);
  const api = await playwright.request.newContext({ baseURL: app.origin });
  const id = await makeChild(api);
  const errors = watchErrors(page);
  await openPeek(page, app.origin, id, S5, LANDSCAPE);
  const p = await skipUntilEq(page, (q) => q.a >= 3 && q.b >= 3 && q.a !== q.b && q.sum <= 20);
  const total = p.a * p.b;
  const native = ['하나', '둘', '셋', '넷', '다섯'];
  const groupWords = ['한 묶음', '두 묶음', '세 묶음', '네 묶음', '다섯 묶음'];
  type Count = { t: string; highlight?: string[]; spoken?: string[]; groupStarts?: number[] };
  const counted = async (): Promise<Count | undefined> => ((await state(page)) as unknown as { effects: Count[] }).effects.find((e) => e.t === 'countTogether');
  // 두 수를 바꿔 고른다(a개씩 b묶음에 "b개씩 a묶음")
  await rowCard(page, 0, p.b).click();
  await rowCard(page, 1, p.a).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(bubble(page)).toContainText('같이 세어 볼까?');
  await noWrongMarkTimes(page);
  const t1 = await counted();
  expect(t1?.spoken).toEqual([...native.slice(0, p.a), ...groupWords.slice(0, p.b)]);
  expect(t1?.highlight).toEqual([...Array.from({ length: p.a }, (_, j) => `p0u${j}`), ...Array.from({ length: p.b }, (_, i) => `p${i}u`)]);
  expect(t1?.groupStarts).toEqual(Array.from({ length: p.b }, (_, i) => p.a + i));
  // 묶음을 세는 동안 둘째 접시 칸 테두리가 굵어지고(강조 id p1u) 어느 점도 강조 색으로 칠해지지 않는다
  const plateOnly = () =>
    page.evaluate(() => {
      const box = document.querySelector('[data-testid="picture-box-p1"]');
      const filled = [...document.querySelectorAll('[data-testid="picture"] [fill]')].filter((e) => /f6dc8a/i.test(e.getAttribute('fill') ?? '')).length;
      return `${box?.getAttribute('stroke-width') ?? ''}:${filled}`;
    });
  await expect.poll(plateOnly, { timeout: 40_000, intervals: [30] }).toBe('0.3:0');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(LANDSCAPE)}-s5-wrong-groups-of.png` });
  await expect.poll(async () => (await state(page)).phase, { timeout: 60_000 }).toBe('ask');
  // 도움 뒤 다시 묻고, 카드 선택 표시는 지워져 있다
  await expect(bubble(page)).toContainText('몇 개씩 몇 묶음일까?');
  await expectGroupsOfCards(page, p);
  await expect(page.locator('[data-testid="cards"] .card.selected')).toHaveCount(0);
  await rowCard(page, 0, p.a).click();
  await rowCard(page, 1, p.b).click();
  await expect(bubble(page)).toContainText('얼마일까?');
  // 틀린 곱: 점을 처음부터 누적으로 세고 접시 사이에서 쉰다(지금과 같음)
  const wrong = p.choices.find((c) => c !== p.sum) as number;
  await cardLabeled(page, wrong).click();
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await noWrongMarkTimes(page);
  const t2 = await counted();
  expect(t2?.spoken).toHaveLength(total);
  expect(t2?.spoken?.[0]).toBe('하나');
  expect(t2?.highlight).toEqual(Array.from({ length: total }, (_, i) => `p${Math.floor(i / p.a)}u${i % p.a}`));
  expect(t2?.groupStarts).toEqual(Array.from({ length: p.b - 1 }, (_, i) => (i + 1) * p.a));
  // 점을 하나씩 세는 동안(점 하나가 강조 색) 접시 칸 테두리는 어느 것도 굵어지지 않는다(M9 T55: 점 강조는 점만 칠한다)
  const dotOnly = () =>
    page.evaluate(() => {
      const filled = [...document.querySelectorAll('[data-testid="picture"] [fill]')].filter((e) => /f6dc8a/i.test(e.getAttribute('fill') ?? '')).length;
      const widths = [...document.querySelectorAll('[data-testid^="picture-box-"]')].map((e) => e.getAttribute('stroke-width'));
      return filled === 0 ? 'none' : [...new Set(widths)].join(',');
    });
  await expect.poll(dotOnly, { timeout: 40_000, intervals: [30] }).toBe('0.1'); // 칸 테두리는 모두 가는 그대로
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${vpName(LANDSCAPE)}-s5-wrong-product-dot.png` });
  await expect.poll(async () => (await state(page)).phase, { timeout: 60_000 }).toBe('ask');
  await cardLabeled(page, p.sum).click();
  await expect(bubble(page)).toContainText(`${p.a} ${TIMES} ${p.b} = ${p.sum}`);
  await noWrongMarkTimes(page);
  expect(errors).toEqual([]);
  await api.dispose();
});
