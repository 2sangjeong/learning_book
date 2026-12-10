// E2E 공용 도우미: 확인용 훅(window.__mb)으로 조각의 화면 좌표를 읽고, 실제 마우스(포인터) 입력으로 끈다.
import { expect, type Page } from '@playwright/test';

export interface Mb {
  state(): { phase: string; problem: { kind?: string; a: number; b: number; sum: number; op?: string; diff?: number; n?: number; left?: number; right?: number; choices?: number[] }; pieces: Array<{ id: string; kind: string; slot: string | null; home: { x: number; y: number }; fixed: boolean }> };
  toClient(x: number, y: number): [number, number] | null;
  pieceClient(id: string): [number, number] | null;
}

export async function typePin(page: Page, pin: string): Promise<void> {
  for (const d of pin) await page.locator(`.pin-pad [data-key="${d}"]`).click();
}

export const state = (page: Page) => page.evaluate(() => (window as unknown as { __mb: Mb }).__mb.state());
export const clientOf = (page: Page, x: number, y: number) =>
  page.evaluate(([px, py]) => (window as unknown as { __mb: Mb }).__mb.toClient(px as number, py as number), [x, y]) as Promise<[number, number]>;
export const pieceAt = (page: Page, id: string) => page.evaluate((i) => (window as unknown as { __mb: Mb }).__mb.pieceClient(i), id) as Promise<[number, number] | null>;
export const slotXY = (i: number) => ({ x: i % 5, y: Math.floor(i / 5) });

/** 조각이 (x, y) 로직 자리의 화면 좌표에 올 때까지 기다린다(움직임이 끝남). */
export async function expectPieceAtLogic(page: Page, id: string, x: number, y: number): Promise<void> {
  // 숫자 카드가 나타나면 무대 크기가 바뀌어 카메라가 다시 맞춰진다: 목표 화면 좌표도 매번 다시 읽는다.
  await expect
    .poll(async () => {
      const [tx, ty] = await clientOf(page, x, y);
      const p = await pieceAt(page, id);
      return p === null ? 999 : Math.hypot(p[0] - tx, p[1] - ty);
    }, { timeout: 5000 })
    .toBeLessThan(2);
}

/** 놓은 조각이 규칙에 받아들여질 때까지 기다린다: 칸에 들어갔거나(slot이 채워짐) 묶여서 사라졌다(조각이 없음).
 * 놓자마자 읽으면 아직 이전 상태라 다음 낱개·칸을 잘못 고른다. 칸 없음(slot null)은 아직이므로 기다린다(?? 로 뭉개지 않는다). */
export async function expectDropApplied(page: Page, id: string): Promise<void> {
  await expect
    .poll(async () => {
      const p = (await state(page)).pieces.find((x) => x.id === id);
      return p === undefined ? 'gone' : p.slot;
    })
    .not.toBeNull();
}

export async function dragTo(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  const steps = 8;
  for (let i = 1; i <= steps; i++) await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
  await page.mouse.up();
}

/** 가장 앞의 낱개(l0 …) 중 아직 칸에 안 들어간 것을 빈 칸 하나로 끈다. 끌어 넣은 (조각, 칸)을 돌려준다. */
export async function dragNextLooseIntoFrame(page: Page): Promise<{ id: string; slot: number }> {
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

/** 화면(캔버스 포함 전체 스크린샷)의 한 점 둘레 5×5 평균 색. 다른 새 탭에서 PNG를 풀어 읽는다(앱 쪽 CSP·훅과 무관, 두 엔진 공통). */
export async function pixelsAt(page: Page, points: Array<[number, number]>): Promise<Rgb[]> {
  const png = (await page.screenshot({ type: 'png' })).toString('base64');
  const size = page.viewportSize() as { width: number; height: number };
  const reader = await page.context().newPage();
  try {
    await reader.setContent('<canvas id="c"></canvas>');
    return await reader.evaluate(
      async ([b64, pts, w]) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + b64;
        await img.decode();
        const canvas = document.getElementById('c') as HTMLCanvasElement;
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
        ctx.drawImage(img, 0, 0);
        const k = img.width / (w as number);
        return (pts as Array<[number, number]>).map(([x, y]) => {
          const d = ctx.getImageData(Math.round(x * k) - 2, Math.round(y * k) - 2, 5, 5).data;
          const sum: [number, number, number] = [0, 0, 0];
          for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) sum[c] = (sum[c] as number) + (d[i + c] as number);
          const n = d.length / 4;
          return sum.map((v) => v / n) as [number, number, number];
        });
      },
      [png, points, size.width] as [string, Array<[number, number]>, number],
    );
  } finally {
    await reader.close();
  }
}

export type Rgb = [number, number, number];
export const rgbDist = (a: Rgb, b: Rgb): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const meanRgb = (xs: Rgb[]): Rgb => [0, 1, 2].map((c) => xs.reduce((s, x) => s + (x[c] as number), 0) / xs.length) as Rgb;
