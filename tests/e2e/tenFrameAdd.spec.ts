import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { clientOf, dragNextLooseIntoFrame, dragTo, expectPieceAtLogic, type Mb, pieceAt, slotXY, state } from './helpers.js';

// 10을 만들어 더하기(ten-frame-add) 3D 뷰. 실제 마우스(포인터) 입력으로 끌고, 확인용 훅(window.__mb)으로 조각의 화면 좌표를 읽는다.
const PIN = '1234';
const STEP = 'math.b2.s2';

/** PIN과 아이 하나를 만들어 둔다(이미 있으면 그대로). 다른 시험 파일이 PIN을 잠가 둘 수 있으므로 필요할 때만 확인한다. */
async function seed(request: APIRequestContext): Promise<string> {
  const { set } = await (await request.get('/api/pin/status')).json();
  if (!set) expect((await request.post('/api/pin/setup', { data: { pin: PIN } })).status()).toBe(201);
  const list = await (await request.get('/api/profiles')).json();
  if (list.length > 0) return list[0].id;
  const verify = await request.post('/api/pin/verify', { data: { pin: PIN } });
  expect(verify.status()).toBe(200);
  const { token } = await verify.json();
  const created = await request.post('/api/profiles', {
    headers: { 'x-parent-token': token },
    data: { name: '시험아이', icon: 'bear', defaults: { voice: false, interaction: 'drag' } },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).id;
}

async function openStep(page: Page, request: APIRequestContext): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|Refused to apply a stylesheet/.test(m.text())) errors.push(m.text());
  });
  const id = await seed(request);
  await page.addInitScript(() => localStorage.setItem('debug', '1'));
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`/#/step/${id}/${STEP}`);
  await expect(page.locator('[data-testid="stage-canvas"]')).toBeVisible();
  await page.waitForFunction(() => '__mb' in window && (window as unknown as { __mb: Mb }).__mb.state() !== null);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('합쳐 볼까?');
  return errors;
}

test('낱개를 빈 칸으로 끌면 스냅, 멀리 놓으면 제자리', async ({ page, request }, info) => {
  const errors = await openStep(page, request);
  // a가 9이면 첫 낱개가 바로 10칸을 채워 막대가 되므로, 다른 문제로 넘겨 칸이 두 개 이상 비는 문제에서 시험한다.
  for (let i = 0; i < 30 && (await state(page)).problem.a >= 9; i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  expect((await state(page)).problem.a).toBeLessThan(9);
  await page.screenshot({ path: info.outputPath('10-start.png') });

  const first = await dragNextLooseIntoFrame(page);
  await expect.poll(async () => (await state(page)).pieces.find((p) => p.id === first.id)?.slot).toBe('f' + first.slot);
  const t = slotXY(first.slot);
  await expectPieceAtLogic(page, first.id, t.x, t.y);

  // 멀리(틀에서 한참 떨어진 빈 곳)에 놓으면 제자리(홈)로 돌아온다
  const s = await state(page);
  const loose = s.pieces.find((p) => p.kind === 'unit' && !p.fixed && p.slot === null);
  if (loose === undefined) throw new Error('낱개가 남아 있어야 한다');
  const from = (await pieceAt(page, loose.id)) as [number, number];
  const far = await clientOf(page, 8, 4); // 틀·낱개 줄에서 먼 곳
  await dragTo(page, from, far);
  await expectPieceAtLogic(page, loose.id, loose.home.x, loose.home.y);
  expect((await state(page)).pieces.find((p) => p.id === loose.id)?.slot).toBeNull();
  await page.screenshot({ path: info.outputPath('11-snapped-and-returned.png') });
  expect(errors).toEqual([]);
});

test('10칸 차면 막대 1개로 바뀌고 숫자 카드 3장', async ({ page, request }, info) => {
  const errors = await openStep(page, request);
  const { problem } = await state(page);
  const toFill = 10 - problem.a;
  for (let i = 0; i < toFill; i++) {
    const d = await dragNextLooseIntoFrame(page);
    if (i < toFill - 1) {
      const t = slotXY(d.slot);
      await expectPieceAtLogic(page, d.id, t.x, t.y);
    }
  }
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
  const s = await state(page);
  expect(s.pieces.filter((p) => p.kind === 'rod')).toHaveLength(1);
  expect(s.pieces.filter((p) => p.slot !== null)).toHaveLength(0); // 틀의 10개는 막대가 되었다
  await expect(page.locator('[data-testid="cards"] .card')).toHaveCount(3);
  await expectPieceAtLogic(page, 'r0', -2, 0.5); // 막대가 홈에 보인다(묶기 움직임이 끝남)
  await page.screenshot({ path: info.outputPath('12-rod.png') });
  expect(errors).toEqual([]);
});

test('틀린 카드 → X 표시 없이 같이 세기 → 다시 고르기 → 식 표시', async ({ page, request }, info) => {
  const errors = await openStep(page, request);
  const { problem } = await state(page);
  for (let i = 0; i < 10 - problem.a; i++) await dragNextLooseIntoFrame(page);
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
  const cards = page.locator('[data-testid="cards"] .card');
  await expect(cards).toHaveCount(3);

  const labels = await cards.allTextContents();
  const wrong = labels.find((l) => l !== String(problem.sum)) as string;
  await cards.filter({ hasText: new RegExp('^' + wrong + '$') }).click();

  // 같이 세기: 틀렸다는 표시 없이 안내 문구가 나오고, 센 뒤에 다시 고를 수 있다
  await expect.poll(async () => (await state(page)).phase).toBe('helping');
  await expect(page.locator('[data-testid="bubble"]')).toContainText('같이 세어 볼까?');
  const shown = (await page.locator('main').textContent()) ?? '';
  expect(shown).not.toMatch(/[✕✗✖×]|땡|틀렸/);
  await page.screenshot({ path: info.outputPath('13-help.png') });
  await expect.poll(async () => (await state(page)).phase, { timeout: 15_000 }).toBe('ask');
  await expect(cards).toHaveCount(3);

  await cards.filter({ hasText: new RegExp('^' + problem.sum + '$') }).click();
  await expect(page.locator('[data-testid="bubble"]')).toContainText(`${problem.a} + ${problem.b} = ${problem.sum}`);
  expect(errors).toEqual([]);
});

test('맞히면 식이 말풍선에 2초 넘게 남고, 그 뒤에 다음 문제로 넘어간다', async ({ page, request }) => {
  const errors = await openStep(page, request);
  const { problem } = await state(page);
  for (let i = 0; i < 10 - problem.a; i++) await dragNextLooseIntoFrame(page);
  await expect.poll(async () => (await state(page)).phase).toBe('ask');
  const bubble = page.locator('[data-testid="bubble"]');
  const equation = `${problem.a} + ${problem.b} = ${problem.sum}`;
  // 화면에 실제로 보인 시간을 재려고 말풍선이 바뀐 시각을 화면 안에서 적는다(시험 쪽 지연이 섞이지 않게).
  await page.evaluate(() => {
    const w = window as unknown as { __bubbleLog: Array<{ at: number; text: string }> };
    w.__bubbleLog = [];
    const el = document.querySelector('[data-testid="bubble"]') as HTMLElement;
    new MutationObserver(() => w.__bubbleLog.push({ at: performance.now(), text: el.textContent ?? '' })).observe(el, { childList: true, characterData: true, subtree: true });
  });
  await page.locator('[data-testid="cards"] .card').filter({ hasText: new RegExp('^' + problem.sum + '$') }).click();
  await expect(bubble).toContainText(equation);
  await expect(bubble).not.toContainText('=', { timeout: 8000 }); // 천천히 보여 준 뒤 다음 문제
  await expect(bubble).toContainText('합쳐 볼까?');
  const log = await page.evaluate(() => (window as unknown as { __bubbleLog: Array<{ at: number; text: string }> }).__bubbleLog);
  const shown = log.findIndex((l) => l.text.includes(equation));
  expect(shown).toBeGreaterThanOrEqual(0);
  const gone = log.slice(shown + 1).find((l) => !l.text.includes(equation));
  expect(gone).toBeDefined();
  expect((gone as { at: number }).at - (log[shown] as { at: number }).at).toBeGreaterThanOrEqual(2000); // 식이 2초 넘게 보였다
  expect(errors).toEqual([]);
});

test('확인용 화면의 "50블록 장면"은 실제 무대에서 fps를 잰다', async ({ page, request }) => {
  test.setTimeout(60_000);
  await openStep(page, request);
  await page.locator('[data-testid="bench-start"]').click();
  await expect(page.locator('[data-testid="bench"]')).toBeVisible();
  await expect(page.locator('[data-testid="bench"] .bench-result')).toContainText('50블록 평균', { timeout: 20_000 });
  const r = await page.evaluate(() => (window as unknown as { __mb: { bench(): { blocks: number; avg: number; frames: number } | null } }).__mb.bench());
  expect(r?.blocks).toBe(50);
  expect(r?.frames).toBeGreaterThan(10);
  expect(r?.avg).toBeGreaterThan(0);
  await page.locator('[data-testid="bench-close"]').click();
  await expect(page.locator('[data-testid="bench"]')).toHaveCount(0);
});

test('마우스 오른쪽·가운데 버튼 누름은 블록을 끌지 않는다(왼쪽 버튼만)', async ({ page, request }) => {
  const errors = await openStep(page, request);
  const s = await state(page);
  const loose = s.pieces.find((p) => p.kind === 'unit' && !p.fixed && p.slot === null);
  if (loose === undefined) throw new Error('낱개가 있어야 한다');
  const from = (await pieceAt(page, loose.id)) as [number, number];
  const used = new Set(s.pieces.filter((p) => p.slot !== null).map((p) => p.slot));
  const free = Array.from({ length: 10 }, (_, i) => i).find((i) => !used.has('f' + i)) as number;
  const to = await clientOf(page, slotXY(free).x, slotXY(free).y); // 빈 칸: 왼쪽 버튼이었다면 여기에 들어갔을 것
  // 실제 브라우저가 버튼 번호를 실어 보내는 pointer 이벤트를 그대로 흉내 낸다.
  await page.evaluate(
    ([f, t]: [[number, number], [number, number]]) => {
      const canvas = document.querySelector('[data-testid="stage-canvas"]') as HTMLCanvasElement;
      const fire = (type: string, x: number, y: number, button: number): void => {
        canvas.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'mouse', button, buttons: type === 'pointerup' ? 0 : 1 << button, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      };
      for (const button of [2, 1]) {
        fire('pointerdown', f[0], f[1], button);
        fire('pointermove', t[0], t[1], button);
        fire('pointerup', t[0], t[1], button);
      }
    },
    [from, to] as [[number, number], [number, number]],
  );
  await page.waitForTimeout(500);
  const after = (await pieceAt(page, loose.id)) as [number, number];
  expect(Math.hypot(after[0] - from[0], after[1] - from[1])).toBeLessThan(2);
  expect((await state(page)).pieces.find((p) => p.id === loose.id)?.slot).toBeNull();
  await dragNextLooseIntoFrame(page); // 왼쪽 버튼 끌기는 그대로 된다
  expect(errors).toEqual([]);
});

// WebGL 그리기 호출 수를 센다(앱 코드에 시험용 훅을 두지 않는다).
const countDraws = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __draws: number };
    w.__draws = 0;
    for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
      for (const m of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
        const proto = C.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
        const orig = proto[m];
        if (orig === undefined) continue;
        proto[m] = function (this: unknown, ...a: unknown[]) {
          w.__draws += 1;
          return orig.apply(this, a);
        };
      }
    }
  });
const draws = (page: Page) => page.evaluate(() => (window as unknown as { __draws: number }).__draws);

test('필요할 때만 그린다: 가만히 두면 그리기가 멈추고, 바뀌면 다시 그린다', async ({ page, request }) => {
  const id = await seed(request);
  await countDraws(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`/#/step/${id}/${STEP}`);
  await expect(page.locator('[data-testid="bubble"]')).toContainText('합쳐 볼까?');
  await page.waitForTimeout(1500);
  const d0 = await draws(page);
  expect(d0).toBeGreaterThan(0); // 처음에는 그렸다
  await page.waitForTimeout(1000);
  expect(await draws(page)).toBe(d0); // 가만히 있는 동안 0번
  await page.locator('[data-testid="skip"]').click(); // 새 문제
  await expect.poll(() => draws(page)).toBeGreaterThan(d0);
  const d1 = await draws(page);
  await page.waitForTimeout(1000);
  expect(await draws(page)).toBe(d1); // 다시 잠든다
});

test('확인용 화면이 켜져 있으면 가만히 있어도 계속 그린다(fps를 재기 위해)', async ({ page, request }) => {
  await countDraws(page);
  await openStep(page, request);
  await page.waitForTimeout(1000);
  const d0 = await draws(page);
  await page.waitForTimeout(1000);
  expect((await draws(page)) - d0).toBeGreaterThan(20);
});

test('확인용 화면을 접으면 "확인" 버튼만 남아 블록 끌기를 가리지 않고, 새로고침 뒤에도 접힌 채이며, 펴면 돌아온다', async ({ page, request }) => {
  const errors = await openStep(page, request);
  const overlay = page.locator('[data-testid="debug"]');
  const toggle = overlay.locator('[data-testid="debug-toggle"]');
  await expect(overlay).toContainText('fps');
  await expect(toggle).toHaveText('접기');
  await toggle.click();
  await expect(toggle).toHaveText('확인');
  expect((await overlay.innerText()).trim()).toBe('확인'); // 눈에 보이는 것은 버튼 하나뿐(숨긴 줄은 innerText에 없다)
  await expect(page.locator('[data-testid="gap-controls"]')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('debug.collapsed.v1'))).toBe('1');
  expect(await page.evaluate(() => '__mb' in window)).toBe(true); // 훅은 그대로
  const box = (await toggle.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(32);

  // 접힌 채로 블록을 끌 수 있다(남는 버튼 말고는 포인터를 막지 않는다). a가 9이면 한 개로 막대가 되어 조각이 사라지므로 넘긴다.
  for (let i = 0; i < 30 && (await state(page)).problem.a >= 9; i++) {
    await page.locator('[data-testid="skip"]').click();
    await page.waitForTimeout(150);
  }
  const first = await dragNextLooseIntoFrame(page);
  await expect.poll(async () => (await state(page)).pieces.find((p) => p.id === first.id)?.slot).toBe('f' + first.slot);

  await page.reload();
  await expect(page.locator('[data-testid="debug"] [data-testid="debug-toggle"]')).toHaveText('확인');
  expect((await page.locator('[data-testid="debug"]').innerText()).trim()).toBe('확인');

  await page.locator('[data-testid="debug"] [data-testid="debug-toggle"]').click();
  await expect(page.locator('[data-testid="debug"] [data-testid="debug-toggle"]')).toHaveText('접기');
  await expect(page.locator('[data-testid="debug"]')).toContainText('fps');
  expect(await page.locator('[data-testid="debug"]').innerText()).toContain('fps');
  expect(await page.evaluate(() => localStorage.getItem('debug.collapsed.v1'))).toBeNull();
  expect(errors).toEqual([]);
});
