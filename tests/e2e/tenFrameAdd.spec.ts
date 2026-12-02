import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// 10을 만들어 더하기(ten-frame-add) 3D 뷰. 실제 마우스(포인터) 입력으로 끌고, 확인용 훅(window.__mb)으로 조각의 화면 좌표를 읽는다.
const PIN = '1234';
const STEP = 'math.b2.s2';

interface Mb {
  state(): { phase: string; problem: { a: number; b: number; sum: number }; pieces: Array<{ id: string; kind: string; slot: string | null; home: { x: number; y: number }; fixed: boolean }> };
  toClient(x: number, y: number): [number, number] | null;
  pieceClient(id: string): [number, number] | null;
}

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

const state = (page: Page) => page.evaluate(() => (window as unknown as { __mb: Mb }).__mb.state());
const clientOf = (page: Page, x: number, y: number) =>
  page.evaluate(([px, py]) => (window as unknown as { __mb: Mb }).__mb.toClient(px as number, py as number), [x, y]) as Promise<[number, number]>;
const pieceAt = (page: Page, id: string) => page.evaluate((i) => (window as unknown as { __mb: Mb }).__mb.pieceClient(i), id) as Promise<[number, number] | null>;
const slotXY = (i: number) => ({ x: i % 5, y: Math.floor(i / 5) });

/** 조각이 (x, y) 로직 자리의 화면 좌표에 올 때까지 기다린다(움직임이 끝남). */
async function expectPieceAtLogic(page: Page, id: string, x: number, y: number): Promise<void> {
  const [tx, ty] = await clientOf(page, x, y);
  await expect
    .poll(async () => {
      const p = await pieceAt(page, id);
      return p === null ? 999 : Math.hypot(p[0] - tx, p[1] - ty);
    }, { timeout: 5000 })
    .toBeLessThan(2);
}

async function dragTo(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  const steps = 8;
  for (let i = 1; i <= steps; i++) await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
  await page.mouse.up();
}

/** 가장 앞의 낱개(l0 …) 중 아직 칸에 안 들어간 것을 빈 칸 하나로 끈다. 끌어 넣은 (조각, 칸)을 돌려준다. */
async function dragNextLooseIntoFrame(page: Page): Promise<{ id: string; slot: number }> {
  const s = await state(page);
  const used = new Set(s.pieces.filter((p) => p.slot !== null).map((p) => p.slot));
  const slot = Array.from({ length: 10 }, (_, i) => i).find((i) => !used.has('f' + i)) as number;
  const piece = s.pieces.find((p) => p.kind === 'unit' && !p.fixed && p.slot === null);
  if (piece === undefined) throw new Error('끌 낱개가 없다');
  const from = (await pieceAt(page, piece.id)) as [number, number];
  const target = slotXY(slot);
  await dragTo(page, from, await clientOf(page, target.x, target.y));
  return { id: piece.id, slot };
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
