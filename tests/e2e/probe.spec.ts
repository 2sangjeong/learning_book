import { expect, test } from '@playwright/test';

test('probe 로드, 측정 시작 후 fps 표시, 외부 요청 0', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (u.protocol === 'http:' || u.protocol === 'https:') hosts.add(u.hostname);
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('/probe.html');
  await expect(page.locator('#start')).toBeVisible();
  await page.locator('#start').click();
  await page.waitForTimeout(2000);
  const fps = await page.locator('#fps').innerText();
  expect(Number(fps)).toBeGreaterThan(0);

  expect([...hosts].every((h) => h === 'localhost' || h === '127.0.0.1')).toBe(true);
  expect(errors).toEqual([]);
});

test('결과 보내기: 성공하면 보냈다고 알리고, 실패하면 JSON을 화면에 보인다', async ({ page }) => {
  await page.goto('/probe.html');
  await page.locator('#start').click();
  await page.waitForTimeout(1000);
  await page.locator('#model').fill('시험 기기');
  await page.locator('#send').click();
  await expect(page.locator('#send-status')).toHaveText('보냈습니다');
  await expect(page.locator('#report-json')).toBeHidden();

  await page.route('**/api/probe-report', (r) => r.abort());
  await page.locator('#send').click();
  await expect(page.locator('#report-json')).toBeVisible();
  const shown = JSON.parse(await page.locator('#report-json').innerText());
  expect(shown.model).toBe('시험 기기');
  expect(shown.insecureContextApis.getRandomValues).toBe(true);
  expect(shown.runs.length).toBeGreaterThanOrEqual(1);
});

test('블록을 끌어 틀 칸에 넣으면 성공 횟수가 늘고, 칸 밖에 놓으면 늘지 않는다', async ({ page }) => {
  await page.goto('/probe.html?e2e=1');
  await page.locator('#start').click();
  await page.waitForTimeout(500);
  const pos = () => page.evaluate(() => (window as unknown as { __probeDebug: () => { block: number[]; slot: number[] } }).__probeDebug());
  const { block, slot } = await pos();
  await page.mouse.move(block[0]!, block[1]!);
  await page.mouse.down();
  await page.mouse.move(slot[0]!, slot[1]!, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const moved = await pos();
  expect(Math.abs(moved.block[0]! - slot[0]!)).toBeLessThan(3);
  expect(Math.abs(moved.block[1]! - slot[1]!)).toBeLessThan(3);

  // 칸 밖(화면 왼쪽 아래)에 놓는다
  await page.mouse.move(moved.block[0]!, moved.block[1]!);
  await page.mouse.down();
  await page.mouse.move(40, 700, { steps: 8 });
  await page.mouse.up();

  await page.route('**/api/probe-report', (r) => r.abort());
  await page.locator('#send').click();
  await expect(page.locator('#report-json')).toBeVisible();
  const shown = JSON.parse(await page.locator('#report-json').innerText());
  expect(shown.dragSuccess).toBe(1);
});

test('디버그 훅은 ?e2e=1에서만 열리고, 장면을 다시 만들어도 하나만 남는다', async ({ page }) => {
  const has = () => page.evaluate(() => '__probeDebug' in window);
  await page.goto('/probe.html');
  expect(await has()).toBe(false);
  await page.goto('/probe.html?e2e=1');
  expect(await has()).toBe(true);
  await page.locator('#start').click();
  await page.locator('#lever-dpr').click();
  expect(await has()).toBe(true);
  const { block } = await page.evaluate(() => (window as unknown as { __probeDebug: () => { block: number[] } }).__probeDebug());
  expect(block.length).toBe(2);
});

test('실행마다 순번과 시작 시각이 붙고, 레버는 켜기만 한다', async ({ page }) => {
  await page.goto('/probe.html');
  await page.locator('#start').click();
  await page.waitForTimeout(300);
  await page.locator('#lever-dpr').click();
  await expect(page.locator('#lever-dpr')).toBeDisabled();
  await page.waitForTimeout(300);
  await page.locator('#start').click();
  await page.waitForTimeout(300);
  await page.route('**/api/probe-report', (r) => r.abort());
  await page.locator('#send').click();
  await expect(page.locator('#report-json')).toBeVisible();
  const shown = JSON.parse(await page.locator('#report-json').innerText());
  expect(shown.runs.map((r: { seq: number }) => r.seq)).toEqual([1, 2, 3]);
  expect(shown.runs.every((r: { startedAt: string }) => !Number.isNaN(Date.parse(r.startedAt)))).toBe(true);
  expect(shown.runs[1].levers.dpr15).toBe(true);
  expect('voicesReadyMs' in shown.speech).toBe(true);
});

test('측정 시작을 누르면 speak가 같은 클릭 안에서 바로 불린다(ko-KR)', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __spoken: { lang: string; sync: boolean }[]; __inClick: boolean };
    w.__spoken = [];
    w.__inClick = false;
    document.addEventListener('click', () => { w.__inClick = true; queueMicrotask(() => {}); setTimeout(() => { w.__inClick = false; }, 0); }, true);
    const orig = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      w.__spoken.push({ lang: u.lang, sync: w.__inClick });
      return orig(u);
    };
  });
  await page.goto('/probe.html');
  await page.locator('#start').click();
  await page.waitForTimeout(200);
  const spoken = await page.evaluate(() => (window as unknown as { __spoken: { lang: string; sync: boolean }[] }).__spoken);
  expect(spoken).toEqual([{ lang: 'ko-KR', sync: true }]);
});

test('레버를 누르면 장면을 다시 만들고 새로 잰다', async ({ page }) => {
  await page.goto('/probe.html');
  await expect(page.locator('#lever-dpr')).toBeDisabled();
  await page.locator('#start').click();
  await page.locator('#lever-dpr').click();
  await expect(page.locator('#lever-dpr')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#status')).toContainText('DPR 1.5');
  await page.locator('#lever-shadow').click();
  await page.locator('#lever-aa').click();
  await expect(page.locator('#status')).toContainText('DPR 1.5 + 그림자 끔 + AA 끔');
  await expect(page.locator('#stage canvas')).toHaveCount(1);
});
