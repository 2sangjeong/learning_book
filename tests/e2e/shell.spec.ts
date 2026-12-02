import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// 진행: 첫 실행(빈 DB) → 나머지 → PIN 잠금(60초 잠기므로 마지막). 서버는 프로젝트마다 따로 떠서 시작 때 데이터를 지운다.
test.describe.configure({ mode: 'serial' });

const PIN = '1234';

async function typePin(page: Page, pin: string): Promise<void> {
  for (const d of pin) await page.locator(`.pin-pad [data-key="${d}"]`).click();
}

/** PIN과 아이 하나를 API로 만들어 둔다(이미 있으면 그대로). 아이 id를 돌려준다. */
async function seed(request: APIRequestContext): Promise<string> {
  const { set } = await (await request.get('/api/pin/status')).json();
  if (!set) expect((await request.post('/api/pin/setup', { data: { pin: PIN } })).status()).toBe(201);
  const verify = await request.post('/api/pin/verify', { data: { pin: PIN } });
  expect(verify.status()).toBe(200);
  const { token } = await verify.json();
  const list = await (await request.get('/api/profiles')).json();
  if (list.length > 0) return list[0].id;
  const created = await request.post('/api/profiles', {
    headers: { 'x-parent-token': token },
    data: { name: '시험아이', icon: 'bear', defaults: { voice: false, interaction: 'drag' } },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).id;
}

/**
 * 오류 모으기. 틀린 PIN의 401은 브라우저가 콘솔에 남기므로 네트워크 상태 줄은 뺀다.
 * WebKit은 스크린샷 때 Playwright가 넣는 스타일(캐럿 숨김)을 우리 CSP가 막았다고 알린다. 앱 코드의 오류가 아니다.
 */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|Refused to apply a stylesheet/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

test('첫 실행: PIN 두 번 → 아이 추가 → 아이 선택 → 지도에 2권 2단계만 열림', async ({ page }, info) => {
  const errors = watchErrors(page);
  const hosts = new Set<string>();
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (u.protocol === 'http:' || u.protocol === 'https:') hosts.add(u.hostname);
  });
  const perf = page.waitForRequest((r) => r.url().endsWith('/api/perf') && r.method() === 'POST');

  await page.goto('/');
  await expect(page.locator('[data-screen="setup"] .pin-title')).toContainText('PIN');
  await typePin(page, PIN);
  await expect(page.locator('.pin-title')).toContainText('한 번 더');
  await typePin(page, PIN);

  await expect(page.locator('[data-testid="child-name"]')).toBeVisible();
  await page.locator('[data-testid="child-name"]').fill('시험아이');
  await page.locator('[data-testid="child-submit"]').click();

  await expect(page.locator('[data-screen="profiles"]')).toBeVisible();
  const card = page.locator('.profile-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('시험아이');
  await page.screenshot({ path: info.outputPath('01-child-select.png') });
  await page.screenshot({ path: `.e2e-shots/${info.project.name}-01-child-select.png` });
  await card.click();

  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect(page.locator('.book')).toHaveCount(4);
  await expect(page.locator('.book[data-available="false"]')).toHaveCount(3);
  await expect(page.locator('.book[data-available="false"] .soon')).toHaveText(['곧 열려요', '곧 열려요', '곧 열려요']);
  await expect(page.locator('.dot')).toHaveCount(1); // slice는 2권에 단계가 하나뿐
  await expect(page.locator('.dot[data-state="open"]')).toHaveCount(1);
  await expect(page.locator('.dot[data-state="open"]')).toHaveAttribute('data-step', 'math.b2.s2');
  await expect(page.locator('[data-testid="resume"]')).toBeEnabled();
  await page.screenshot({ path: `.e2e-shots/${info.project.name}-02-map.png` });

  const sent = await perf;
  expect(JSON.parse(sent.postData() ?? '{}')).toMatchObject({ device: 'other' });
  expect(typeof JSON.parse(sent.postData() ?? '{}').msToMenu).toBe('number');
  expect([...hosts].every((h) => h === 'localhost' || h === '127.0.0.1')).toBe(true);
  expect(errors).toEqual([]);
});

test('PIN 패드: 3×4 고정 배치, 입력은 ●로만 보임 (스크린샷)', async ({ page, request }, info) => {
  await seed(request);
  await page.goto('/#/parent');
  const pad = page.locator('.pin-pad');
  await expect(pad).toBeVisible();
  const keys = await pad.locator('.pin-key').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { t: (e.textContent ?? '').trim(), x: Math.round(r.x), y: Math.round(r.y) };
    }),
  );
  expect(keys.map((k) => k.t)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '지움', '0', '닫기']);
  const cols = [...new Set(keys.map((k) => k.x))];
  const rows = [...new Set(keys.map((k) => k.y))];
  expect(cols).toHaveLength(3);
  expect(rows).toHaveLength(4);
  await pad.locator('[data-key="7"]').click();
  await pad.locator('[data-key="3"]').click();
  await expect(page.locator('.pin-dots')).toHaveText('●●○○');
  expect(await page.locator('.pin-dots').textContent()).not.toMatch(/[0-9]/);
  await page.screenshot({ path: `.e2e-shots/${info.project.name}-03-pin-pad.png` });
  await page.locator('[data-key="close"]').click();
  await expect(page.locator('[data-screen="profiles"]')).toBeVisible();
});

test('K15: 아이 화면의 모든 버튼을 눌러도 PIN 없이 #/parent·#/settings에 못 들어간다', async ({ page, request }) => {
  test.setTimeout(120_000);
  const id = await seed(request);
  // 해시만 다른 주소로 가면 문서가 그대로라 앞 시도의 PIN 패드가 남는다: 매번 새로 연다.
  const open = async (route: string): Promise<void> => {
    await page.goto('/' + route);
    await page.reload();
    await page.waitForSelector('main[data-screen]');
  };
  const routes = ['#/profiles', `#/map/${id}`, `#/step/${id}/math.b2.s2`];
  const adultOnly = page.locator('[data-screen="parent"], [data-screen="settings"]');
  for (const route of routes) {
    await open(route);
    const n = await page.locator('main button:visible').count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      await open(route);
      await page.locator('main button:visible').nth(i).click();
      await page.waitForTimeout(150);
      expect(page.url()).not.toMatch(/#\/(parent|settings)/);
      await expect(adultOnly).toHaveCount(0);
    }
  }
  // 주소를 직접 쳐도 PIN 패드가 먼저 나오고, 어른 화면은 만들어지지 않는다.
  for (const direct of ['#/parent', '#/settings', `#/settings/${id}`]) {
    await page.goto('/' + direct);
    await page.reload();
    await expect(page.locator('[data-testid="pin-overlay"]')).toBeVisible();
    await expect(adultOnly).toHaveCount(0);
  }
  // 어른 버튼은 PIN 패드만 연다.
  await page.goto(`/#/map/${id}`);
  await page.locator('[data-testid="adult"]').click();
  await expect(page.locator('[data-testid="pin-overlay"]')).toBeVisible();
  await expect(adultOnly).toHaveCount(0);
});

test('PIN을 맞히면 어른 메뉴가 열리고, 설정에서 확인용 화면을 켜면 fps가 보임(기본은 숨김)', async ({ page, request }) => {
  const id = await seed(request);
  const errors = watchErrors(page);
  await page.goto(`/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect(page.locator('[data-testid="debug"]')).toHaveCount(0);
  expect(await page.evaluate(() => '__mb' in window)).toBe(false);

  await page.locator('[data-testid="adult"]').click();
  await typePin(page, PIN);
  await expect(page.locator('[data-testid="adult-menu"]')).toBeVisible();
  await page.locator('[data-testid="to-settings"]').click();
  await expect(page.locator('[data-screen="settings"]')).toBeVisible();
  await page.locator('[data-testid="debug-toggle"]').click();
  const overlay = page.locator('[data-testid="debug"]');
  await expect(overlay).toBeVisible();
  await expect(overlay).toContainText('버전 e2e');
  await expect.poll(async () => /fps \d/.test((await overlay.textContent()) ?? ''), { timeout: 8000 }).toBe(true);
  expect(await page.evaluate(() => '__mb' in window)).toBe(true);

  await page.reload(); // 켜 둔 상태는 기기에 남는다
  await expect(page.locator('[data-testid="debug"]')).toBeVisible();
  await page.locator('[data-testid="pin-overlay"] [data-key="close"]').click();
  await expect(errors).toEqual([]);
});

test('어른 화면을 나갔다 다시 들어가면 10분 안이어도 PIN을 다시 묻는다(설정, 부모 보기 모두)', async ({ page, request }) => {
  const id = await seed(request);
  const errors = watchErrors(page);
  await page.goto(`/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  for (const target of ['to-settings', 'to-parent', 'to-settings']) {
    await page.locator('[data-testid="adult"]').click();
    await expect(page.locator('.pin-pad')).toBeVisible(); // 앞의 PIN을 기억하지 않는다
    await typePin(page, PIN);
    await page.locator(`[data-testid="${target}"]`).click();
    await expect(page.locator(target === 'to-settings' ? '[data-screen="settings"]' : '[data-screen="parent"]')).toBeVisible();
    await page.goBack();
    await page.goto(`/#/map/${id}`);
    await expect(page.locator('[data-screen="map"]')).toBeVisible();
  }
  // 어른 화면을 떠난 뒤 주소로 곧바로 들어가도 PIN 패드가 먼저 나온다
  await page.evaluate(() => { location.hash = '#/settings'; });
  await expect(page.locator('[data-testid="pin-overlay"]')).toBeVisible();
  await page.locator('[data-testid="pin-overlay"] [data-key="close"]').click();
  expect(errors).toEqual([]);
});

test('제스처 막기: viewport meta, touch-action:none, contextmenu 기본 동작 막힘', async ({ page, request }) => {
  const id = await seed(request);
  await page.goto(`/#/map/${id}`);
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  const meta = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(meta).toContain('user-scalable=no');
  expect(meta).toContain('maximum-scale=1');
  expect(await page.evaluate(() => getComputedStyle(document.body).touchAction)).toBe('none');
  const prevented = await page.evaluate(() =>
    ['contextmenu', 'dblclick', 'dragstart', 'selectstart'].map((t) => {
      const e = new Event(t, { bubbles: true, cancelable: true });
      document.body.dispatchEvent(e);
      return e.defaultPrevented;
    }),
  );
  expect(prevented).toEqual([true, true, true, true]);
});

test('단계 화면: 블록을 채우고 답하면 기록이 서버 진도에 반영된다(확인용 훅으로 진행)', async ({ page, request }) => {
  const id = await seed(request);
  const errors = watchErrors(page);
  await page.addInitScript(() => localStorage.setItem('debug', '1'));
  await page.goto(`/#/map/${id}`);
  await page.locator('[data-testid="resume"]').click();
  await expect(page.locator('[data-screen="step"]')).toBeVisible();
  await expect(page.locator('[data-testid="bubble"]')).toContainText('합쳐 볼까?');
  await expect(page.locator('[data-testid="skip"]')).toBeVisible();
  await page.waitForFunction(() => '__mb' in window);

  const sum = await page.evaluate(() => {
    const mb = (window as unknown as { __mb: { state(): { problem: { a: number; b: number; sum: number }; pieces: Array<{ id: string; slot: string | null; fixed: boolean }> }; dispatch(a: unknown): void } }).__mb;
    const s = mb.state();
    const used = new Set(s.pieces.filter((p) => p.slot !== null).map((p) => p.slot));
    const free = Array.from({ length: 10 }, (_, i) => i).filter((i) => !used.has('f' + i));
    const loose = s.pieces.filter((p) => !p.fixed);
    free.forEach((slotIndex, k) => mb.dispatch({ t: 'drop', pieceId: loose[k]!.id, at: { x: slotIndex % 5, y: Math.floor(slotIndex / 5) } }));
    return s.problem.sum;
  });
  const cards = page.locator('[data-testid="cards"] .card');
  await expect(cards).toHaveCount(3);
  await cards.filter({ hasText: new RegExp('^' + sum + '$') }).click();

  await expect
    .poll(async () => {
      const prog = await (await request.get(`/api/profiles/${id}/progress`)).json();
      return prog['math.b2.s2']?.cleanKeys?.length ?? 0;
    }, { timeout: 15_000 })
    .toBe(1);
  await expect(page.locator('[data-testid="debug"]')).toContainText('answer');
  expect(errors).toEqual([]);
});

test('PIN 5번 틀리면 잠금 문구, 새로고침해도 잠금 유지', async ({ page, request }) => {
  await seed(request);
  await page.goto('/#/parent');
  await expect(page.locator('.pin-pad')).toBeVisible();
  for (let i = 0; i < 5; i++) {
    await typePin(page, '0000');
    await expect(page.locator('.pin-message')).not.toHaveText(''); // 서버 답이 올 때까지(그동안 입력은 막혀 있다)
  }
  await expect(page.locator('.pin-message')).toHaveText('1분 뒤에 다시 해 주세요');
  await page.reload();
  await expect(page.locator('.pin-pad')).toBeVisible();
  await typePin(page, PIN); // 맞는 PIN도 잠긴 동안은 안 된다
  await expect(page.locator('.pin-message')).toHaveText('1분 뒤에 다시 해 주세요');
  await page.waitForTimeout(300);
  await expect(page.locator('[data-screen="parent"]')).toHaveCount(0);
});
