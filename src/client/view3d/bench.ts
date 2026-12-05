// 확인용 화면의 "50블록 장면"(K1): 실제 무대·인스턴싱으로 낱개 50개를 계속 움직이며 평균 fps를 잰다.
import { h } from '../dom.js';
import { createFpsMeter } from '../probe/fpsMeter.js';
import { createBlocks, type BlockItem } from './blocks.js';
import { createStage } from './stage.js';

export const BENCH_BLOCKS = 50;
export const BENCH_MS = 5000;
const COLS = 10;

export interface BenchResult {
  blocks: number;
  avg: number;
  min: number;
  frames: number;
}

/** 단계 화면과 같은 createStage 기본값으로 5초 재고, 결과를 알린 뒤 닫기 버튼을 보여 준다. */
export function runBench(host: HTMLElement, onResult: (r: BenchResult) => void, onClose: () => void = () => {}): () => void {
  const canvas = h('canvas', { class: 'stage-canvas' });
  const text = h('div', { class: 'bench-result', text: '재는 중…' });
  const close = h('button', { class: 'choice', text: '닫기', attrs: { type: 'button', 'data-testid': 'bench-close' } });
  const overlay = h('div', { class: 'bench-overlay', attrs: { 'data-testid': 'bench' } }, canvas, text, close);
  host.append(overlay);

  const stage = createStage(canvas, { continuous: () => true }); // 재는 동안은 계속 그린다
  const blocks = createBlocks(stage.scene, { unitCap: BENCH_BLOCKS, rodCap: 1, shadows: true });
  const rows = Math.ceil(BENCH_BLOCKS / COLS);
  const bounds = { minX: -0.5, maxX: COLS - 0.5, minY: -0.5, maxY: rows + 0.5 };
  const slots = Array.from({ length: COLS }, (_, i) => ({ x: i, y: rows + 0.5 }));
  blocks.setSlots(slots);
  stage.fit(bounds);

  let elapsed = 0;
  const t0 = performance.now();
  const meter = createFpsMeter();
  let finished = false;
  const off = stage.onFrame((dt) => {
    elapsed += dt;
    if (!finished) meter.tick(performance.now()); // 실제 시각으로 잰다(dt는 튀지 않게 잘려 있다)
    const items: BlockItem[] = Array.from({ length: BENCH_BLOCKS }, (_, i) => ({
      kind: 'unit',
      x: (i % COLS) + 0.28 * Math.sin(elapsed * 0.0007 + i * 0.9),
      y: Math.floor(i / COLS) + 0.28 * Math.cos(elapsed * 0.0006 + i * 1.3),
      lift: 0.18 * (1 + Math.sin(elapsed * 0.0009 + i * 0.5)),
    }));
    blocks.setItems(items);
    if (!finished && performance.now() - t0 >= BENCH_MS) {
      finished = true;
      const s = meter.summary();
      const r: BenchResult = { blocks: BENCH_BLOCKS, avg: s.avg, min: s.min, frames: s.frames };
      text.textContent = `${BENCH_BLOCKS}블록 평균 ${s.avg.toFixed(1)}fps (가장 느린 순간 ${s.min.toFixed(1)})`;
      onResult(r);
    }
  });

  const stop = (): void => {
    off();
    blocks.dispose();
    stage.dispose();
    overlay.remove();
    onClose();
  };
  close.addEventListener('click', stop);
  return stop;
}
