import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test as base } from '@playwright/test';
import { loadContentFile } from '../../src/content/loader.js';
import { buildManifest } from '../../src/logic/voice.js';
import { REPO_ROOT } from '../fixtures/paths.js';
import { typePin } from './helpers.js';
import { type App, startApp } from './server.js';
import { makeTonePack, removePack, type TonePack } from './tonePack.js';

// 목소리 고르기(T24): 지도의 목소리 버튼(PIN 없음), 합성음 팩 재생 요청, 확인용 화면의 지연·캐시 칸.
// 팩은 ffmpeg 사인파로 만든 합성음이다(실제 목소리 아님). 시험마다 자기 서버를 띄운다.
const PIN = '1234';
const SLICE = join(REPO_ROOT, 'content/math.slice.json');
const SHOTS = join(REPO_ROOT, '.e2e-shots');

let pack: TonePack;
let packRoot = '';
base.beforeAll(async () => {
  packRoot = mkdtempSync(join(tmpdir(), 'mb-tone-'));
  const manifest = buildManifest(loadContentFile(SLICE));
  pack = await makeTonePack(packRoot, 'e2e-tone', '시험 음', manifest.entries.map((e) => e.key));
  mkdirSync(SHOTS, { recursive: true });
});
base.afterAll(() => removePack(packRoot));

const test = base.extend<{ app: App; childId: string }>({
  app: [
    async ({}, use) => {
      const { app, stop } = await startApp(SLICE, null, { VOICES_DIR: packRoot });
      await use(app);
      stop();
    },
    { scope: 'test' },
  ],
  childId: async ({ app, request }, use) => {
    expect((await request.post(`${app.origin}/api/pin/setup`, { data: { pin: PIN } })).status()).toBe(201);
    const { token } = await (await request.post(`${app.origin}/api/pin/verify`, { data: { pin: PIN } })).json();
    const created = await request.post(`${app.origin}/api/profiles`, { headers: { 'x-parent-token': token }, data: { name: '시험아이', icon: 'bear', defaults: { interaction: 'drag' } } });
    expect(created.status()).toBe(201);
    await use((await created.json()).id);
  },
});

async function openMap(page: Page, app: App, childId: string): Promise<void> {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${app.origin}/`);
  await page.locator(`[data-profile="${childId}"]`).click();
  await expect(page.locator('[data-testid="voice-button"]')).toBeVisible();
}

const voiceOf = async (page: Page, app: App, childId: string): Promise<string> => {
  const list = (await (await page.request.get(`${app.origin}/api/profiles`)).json()) as Array<{ id: string; settings: { voice: string } }>;
  return list.find((p) => p.id === childId)!.settings.voice;
};

test('지도에서 PIN 없이 목소리를 "끔"으로 바꾸면 새로고침 뒤에도 끔', async ({ page, app, childId }, info) => {
  await openMap(page, app, childId);
  const button = page.locator('[data-testid="voice-button"]');
  await expect(button).toHaveText('🔊 기기 음성'); // 기본값
  await expect(page.locator('[data-testid="voice-options"]')).toBeHidden();
  await page.screenshot({ path: join(SHOTS, `voice-${info.project.name}-1-button.png`) });
  await button.click();
  const options = page.locator('[data-testid="voice-options"] button');
  await expect(options).toHaveText(['시험 음', '기기 음성', '끔']); // 팩 label, 기기 음성, 끔 순서
  await page.screenshot({ path: join(SHOTS, `voice-${info.project.name}-2-open.png`) });
  await page.locator('[data-voice="off"]').click();
  await expect(button).toHaveText('🔊 끔');
  await expect(page.locator('.pin-pad')).toHaveCount(0); // PIN을 묻지 않는다
  expect(await voiceOf(page, app, childId)).toBe('off');
  await page.reload();
  await expect(page.locator('[data-testid="voice-button"]')).toHaveText('🔊 끔');
  await page.locator('[data-testid="voice-button"]').click();
  await expect(page.locator('[data-voice="off"]')).toHaveClass(/selected/);
});

test('설정(PIN) 화면과 아이 추가 폼에 음성 항목이 없다', async ({ page, app, childId }) => {
  await openMap(page, app, childId);
  await page.locator('[data-testid="adult"]').click();
  await typePin(page, PIN);
  await page.locator('[data-testid="to-settings"]').click();
  const settings = page.locator('[data-screen="settings"]');
  await expect(settings).toBeVisible();
  await expect(page.locator('[data-testid="child-name"]')).toBeVisible(); // 아이 추가 폼이 같은 화면에 있다
  await expect(page.locator('[data-testid="voice-toggle"]')).toHaveCount(0);
  await expect(settings).not.toContainText('음성');
  await expect(settings).not.toContainText('목소리');
  await expect(page.locator('[data-testid="mode-drag"]')).toBeVisible(); // 조작 방식은 그대로
});

test('합성음 팩을 고르면 문제 시작 때 /api/voices/<id>/clips/ 요청이 나가고, 모든 요청 host는 앱 host(K7)', async ({ page, app, childId }) => {
  const hosts = new Set<string>();
  const clipUrls: string[] = [];
  let entered = false;
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    hosts.add(u.host);
    if (entered && u.pathname.startsWith(`/api/voices/${pack.id}/clips/`)) clipUrls.push(u.pathname.split('/').pop() as string);
  });
  await page.addInitScript(() => {
    localStorage.setItem('debug', '1');
    // 실제로 디코딩된 클립이 재생됐는지 센다(무음 열기용 1샘플 버퍼는 뺀다)
    const w = window as unknown as { __clipStarts: number };
    w.__clipStarts = 0;
    const orig = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a: Parameters<typeof orig>): void {
      if (this.buffer !== null && this.buffer.duration > 0.1) w.__clipStarts += 1;
      return orig.apply(this, a);
    };
  });
  await openMap(page, app, childId);
  await page.locator('[data-testid="voice-button"]').click();
  await page.locator(`[data-voice="${pack.id}"]`).click();
  await expect(page.locator('[data-testid="voice-button"]')).toHaveText(`🔊 ${pack.label}`);
  expect(await voiceOf(page, app, childId)).toBe(pack.id);
  entered = true;
  await page.locator('[data-testid="resume"]').click();
  await expect(page.locator('[data-testid="stage-canvas"]')).toBeVisible();
  const sentenceFiles = new Set(
    buildManifest(loadContentFile(SLICE)).entries.filter((e) => e.kind === 'sentence').map((e) => pack.clips[e.key] as string),
  );
  // 문제 시작 때 읽을 문장(소개)의 클립 요청이 나간다
  await expect.poll(() => clipUrls.some((f) => sentenceFiles.has(f)), { timeout: 10_000 }).toBe(true);
  // 받은 클립이 디코딩되어 실제로 재생된다(기기 음성으로 떨어지지 않았다)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __clipStarts: number }).__clipStarts), { timeout: 10_000 }).toBeGreaterThan(0);
  // 확인용 화면: 지연 ms가 채워진다(소리 시작까지)
  await expect(page.locator('[data-testid="debug"]')).toContainText(/음성 지연 \d+ms/, { timeout: 10_000 });
  expect(hosts).toEqual(new Set([new URL(app.origin).host]));
});

test('확인용 화면에 마지막 지연 ms와 cf-cache-status 칸이 보인다', async ({ page, app, childId }) => {
  await page.addInitScript(() => localStorage.setItem('debug', '1'));
  await openMap(page, app, childId);
  const overlay = page.locator('[data-testid="debug"]');
  await expect(overlay).toContainText('음성 지연');
  await expect(overlay).toContainText('음성 캐시');
  await expect(overlay).toContainText(/음성 지연 -/); // 아직 읽은 문장이 없다
  const hook = await page.evaluate(() => (window as unknown as { __mb: { voice(): { latencyMs: number | null; cacheStatus: string | null; audioSession: string } } }).__mb.voice());
  expect(hook).toMatchObject({ latencyMs: null, cacheStatus: null });
  expect(typeof hook.audioSession).toBe('string');
  await expect(overlay).toContainText('오디오 세션: ');
});

test('새로고침·복원처럼 #/map을 바로 열어도 첫 터치 안에서 오디오가 열린다(아이 고르기 터치 없음)', async ({ page, app, childId }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __resumes: number; __silentSpeaks: number };
    w.__resumes = 0;
    const orig = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function (): Promise<void> {
      w.__resumes += 1;
      return orig.call(this);
    };
  });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${app.origin}/#/map/${childId}`);
  await expect(page.locator('[data-testid="voice-button"]')).toBeVisible();
  const resumes = (): Promise<number> => page.evaluate(() => (window as unknown as { __resumes: number }).__resumes);
  expect(await resumes()).toBe(0); // 터치 전에는 열지 않는다
  await page.locator('.who').click(); // 아무 곳이나 첫 터치
  expect(await resumes()).toBeGreaterThan(0);
  const after = await resumes();
  await page.locator('.who').click();
  expect(await resumes()).toBe(after); // 한 번만
});

test('잠자기에서 깨어난 뒤 첫 터치에서 AudioContext를 새로 만들고, 다음 말풍선의 클립 소리가 다시 난다', async ({ page, app, childId }) => {
  await page.addInitScript(() => {
    localStorage.setItem('debug', '1');
    const w = window as unknown as { __ctxCount: number; __clipStarts: number };
    w.__ctxCount = 0;
    w.__clipStarts = 0;
    const Orig = window.AudioContext;
    window.AudioContext = class extends Orig {
      constructor(...a: ConstructorParameters<typeof Orig>) {
        super(...a);
        w.__ctxCount += 1;
      }
    };
    const orig = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a: Parameters<typeof orig>): void {
      if (this.buffer !== null && this.buffer.duration > 0.1) w.__clipStarts += 1;
      return orig.apply(this, a);
    };
  });
  const read = (k: '__ctxCount' | '__clipStarts'): Promise<number> => page.evaluate((key) => (window as unknown as Record<string, number>)[key] as number, k);
  await openMap(page, app, childId);
  await page.locator('[data-testid="voice-button"]').click();
  await page.locator(`[data-voice="${pack.id}"]`).click();
  await expect(page.locator('[data-testid="voice-button"]')).toHaveText(`🔊 ${pack.label}`);
  await page.locator('[data-testid="resume"]').click();
  await expect(page.locator('[data-testid="stage-canvas"]')).toBeVisible();
  await expect.poll(() => read('__clipStarts'), { timeout: 10_000 }).toBeGreaterThan(0); // 소리 경로가 시작됐다
  await expect(page.locator('[data-testid="debug"]')).toContainText(/음성 지연 \d+ms/, { timeout: 10_000 });
  const ctxBefore = await read('__ctxCount');
  expect(ctxBefore).toBeGreaterThan(0);
  // 잠자기: 숨김 → 보임 이벤트를 흉내 낸다
  await page.evaluate(() => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });
  expect(await read('__ctxCount')).toBe(ctxBefore); // 터치 전에는 새로 만들지 않는다
  await page.locator('[data-testid="bubble"]').click(); // 깨어난 뒤 첫 터치
  await expect.poll(() => read('__ctxCount')).toBe(ctxBefore + 1);
  const startsAfterTap = await read('__clipStarts');
  await page.locator('[data-testid="skip"]').click(); // 다음 말풍선(새 문제의 소개)
  await expect.poll(() => read('__clipStarts'), { timeout: 10_000 }).toBeGreaterThan(startsAfterTap);
  expect(await read('__ctxCount')).toBe(ctxBefore + 1); // 한 번만 새로 만든다
  await expect(page.locator('[data-testid="debug"]')).toContainText(/음성 지연 \d+ms/);
});

test('확인용 화면에 쉼 조절 두 칸과 들어 보기 버튼, 값이 새로고침 뒤에도 유지', async ({ page, app, childId }, info) => {
  await page.addInitScript(() => localStorage.setItem('debug', '1'));
  await openMap(page, app, childId);
  const sentence = page.locator('[data-testid="gap-sentence"]');
  const word = page.locator('[data-testid="gap-word"]');
  await expect(sentence).toBeVisible();
  await expect(word).toBeVisible();
  await expect(sentence).toHaveValue('600'); // 기본값
  await expect(word).toHaveValue('550');
  await expect(sentence).toHaveAttribute('max', '1500');
  await expect(word).toHaveAttribute('max', '1000');
  await expect(page.locator('[data-testid="gap-preview"]')).toBeHidden(); // 팩을 고르지 않았다
  await sentence.fill('800');
  await word.fill('150');
  await expect(page.locator('[data-testid="gap-controls"]')).toContainText('800');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('voice.gaps.v1') as string))).toEqual({ sentenceGapMs: 800, wordGapMs: 150 });
  // 1초마다 다시 그려도 칸은 그대로(끄는 도중 끊기지 않는다)
  const handle = await sentence.elementHandle();
  await page.waitForTimeout(1200);
  expect(await sentence.elementHandle().then((h2) => h2!.evaluate((a, b) => a === b, handle))).toBe(true);
  // 팩을 고르면 들어 보기가 보이고, 누르면 문장 두 개와 숫자 다섯 클립이 순서대로 재생된다
  await page.locator('[data-testid="voice-button"]').click();
  await page.locator(`[data-voice="${pack.id}"]`).click();
  const preview = page.locator('[data-testid="gap-preview"]');
  await expect(preview).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => {
    const w = window as unknown as { __starts: number[] };
    w.__starts = [];
    const orig = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a: Parameters<typeof orig>): void {
      if (this.buffer !== null && this.buffer.duration > 0.1) w.__starts.push(performance.now());
      return orig.apply(this, a);
    };
  });
  const startsNow = (): Promise<number[]> => page.evaluate(() => (window as unknown as { __starts: number[] }).__starts);
  await preview.click();
  await expect.poll(async () => (await startsNow()).length, { timeout: 15_000 }).toBe(7);
  const first = await startsNow();
  // 문장 쉼 800(+클립 0.15초)과 숫자 쉼 150: 기본값 600/550이면 각각 약 750, 700이라 아래 단언이 깨진다
  expect(first[1]! - first[0]!).toBeGreaterThanOrEqual(900);
  expect(first[3]! - first[2]!).toBeLessThan(500);
  await page.screenshot({ path: join(SHOTS, `debug-gaps-${info.project.name}.png` ) });
  // 이미 만들어진 speaker에도 쉼을 바꾸면 다음 말부터 새 값이 쓰인다(gaps.subscribe → setGaps)
  await page.waitForTimeout(500); // 마지막 클립이 끝나기를 기다린다
  await sentence.fill('0');
  await word.fill('500');
  await page.evaluate(() => { (window as unknown as { __starts: number[] }).__starts.length = 0; });
  await preview.click();
  await expect.poll(async () => (await startsNow()).length, { timeout: 15_000 }).toBe(7);
  const second = await startsNow();
  expect(second[1]! - second[0]!).toBeLessThan(500);
  expect(second[3]! - second[2]!).toBeGreaterThan(550);
  await page.reload();
  await expect(page.locator('[data-testid="gap-sentence"]')).toHaveValue('0');
  await expect(page.locator('[data-testid="gap-word"]')).toHaveValue('500');
});

for (const vp of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
  test(`확인용 화면 쉼 조절 칸이 폰 화면 ${vp.width}x${vp.height}에서 잘리지 않고 손가락으로 잡을 만하다`, async ({ page, app, childId }) => {
    await page.addInitScript(() => localStorage.setItem('debug', '1'));
    await openMap(page, app, childId);
    await page.setViewportSize(vp);
    await page.locator('[data-testid="voice-button"]').click();
    await page.locator(`[data-voice="${pack.id}"]`).click();
    await expect(page.locator('[data-testid="gap-preview"]')).toBeVisible({ timeout: 10_000 });
    for (const id of ['gap-sentence', 'gap-word', 'gap-preview']) {
      const el = page.locator(`[data-testid="${id}"]`);
      await expect(el).toBeVisible();
      const box = (await el.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
      expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
      if (id !== 'gap-preview') expect(box.height).toBeGreaterThanOrEqual(32);
    }
    // 상자 밖으로 잘려 보이지 않는다: 조절 칸이 상자 안쪽에 온전히 들어 있다
    const overlay = (await page.locator('[data-testid="debug"]').boundingBox())!;
    const last = (await page.locator('[data-testid="gap-preview"]').boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(overlay.y + overlay.height);
    expect(overlay.width).toBeLessThanOrEqual(300);
    await page.locator('[data-testid="gap-word"]').fill('700'); // 실제로 조작된다
    await expect(page.locator('[data-testid="gap-controls"]')).toContainText('700');
    // 접기 버튼(펼친 상태, 접은 상태 모두)이 화면 안에 있고 손가락으로 누를 만하다
    const toggle = page.locator('[data-testid="debug-collapse"]');
    for (const label of ['접기', '확인']) {
      await expect(toggle).toHaveText(label);
      const b = (await toggle.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
      expect(b.height).toBeGreaterThanOrEqual(32);
      if (label === '접기') await toggle.click();
    }
    await expect(page.locator('[data-testid="gap-controls"]')).toBeHidden();
  });
}

test('목소리를 고르자마자(저장이 끝나기 전에) "이어서 하기"를 눌러도 고른 목소리로 시작한다', async ({ page, app, childId }) => {
  const clipUrls: string[] = [];
  let entered = false;
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (entered && u.pathname.startsWith(`/api/voices/${pack.id}/clips/`)) clipUrls.push(u.pathname);
  });
  // 목소리 저장 응답을 늦춰 경합을 만든다(실제로는 느린 연결에서 생긴다)
  await page.route('**/api/profiles/*/voice', async (route) => {
    await new Promise((r) => setTimeout(r, 800));
    await route.continue();
  });
  await openMap(page, app, childId);
  await page.locator('[data-testid="voice-button"]').click();
  entered = true;
  await page.locator(`[data-voice="${pack.id}"]`).click();
  await page.locator('[data-testid="resume"]').click(); // 저장 응답이 오기 전에 바로
  await expect(page.locator('[data-testid="stage-canvas"]')).toBeVisible({ timeout: 15_000 });
  expect(await voiceOf(page, app, childId)).toBe(pack.id);
  await expect.poll(() => clipUrls.length, { timeout: 15_000 }).toBeGreaterThan(0); // 기기 음성으로 시작하지 않았다
});

test('저장 응답이 아주 늦어도 "이어서 하기"는 최대 약 1.5초만 기다리고 시작한다', async ({ page, app, childId }) => {
  let saved = false;
  await page.route('**/api/profiles/*/voice', async (route) => {
    await new Promise((r) => setTimeout(r, 6000));
    saved = true;
    await route.continue();
  });
  await openMap(page, app, childId);
  await page.locator('[data-testid="voice-button"]').click();
  await page.locator(`[data-voice="${pack.id}"]`).click();
  const t0 = Date.now();
  await page.locator('[data-testid="resume"]').click();
  await expect(page.locator('[data-testid="stage-canvas"]')).toBeVisible({ timeout: 4000 });
  expect(Date.now() - t0).toBeLessThan(4000);
  expect(saved).toBe(false); // 저장이 끝나기 전에 시작했다
});
