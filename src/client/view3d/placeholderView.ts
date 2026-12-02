// T10이 진짜 3D 무대로 바꾸기 전의 자리표시 view. 상태를 평면 DOM 사각형으로만 보여 주고, 아이 입력은 받지 않는다.
import { h, clear } from '../dom.js';
import type { Action, Effect, PieceView, SlotView } from '../../logic/activities/contract.js';
import type { ActivityView, Stage } from './contract.js';

const UNIT = 30; // 로직 좌표 한 칸의 픽셀 수
const OFFSET = 3; // 막대 홈(x=-2)이 보이도록 오른쪽으로 민다
const PAD = 12;

/** 자리표시 view는 무대를 쓰지 않는다. T10이 진짜 Stage로 바꾼다. */
export const nullStage: Stage = {
  toLogic: (x, y) => ({ x, y }),
  onFrame: () => () => {},
  fps: () => 0,
  dispose: () => {},
  scene: undefined as never,
};

const DELAY: Record<Effect['t'], number> = { say: 0, snap: 120, return: 120, bundle: 300, countTogether: 900, showEquation: 1500 };

export function createPlaceholderView(container: HTMLElement): ActivityView {
  let root: HTMLElement | null = null;
  let cb: ((a: Action) => void) | null = null;
  const box = (cls: string, x: number, y: number, w: number): HTMLElement => {
    const el = h('div', { class: cls });
    el.style.left = `${PAD + (x + OFFSET - 0.45) * UNIT}px`;
    el.style.top = `${PAD + (y - 0.45) * UNIT}px`;
    el.style.width = `${w * UNIT * 0.9}px`;
    return el;
  };
  return {
    mount(): void {
      root = h('div', { class: 'ph-stage', attrs: { 'data-testid': 'stage' } });
      container.append(root);
    },
    render(pieces: PieceView[], slots: SlotView[]): void {
      if (root === null) return;
      clear(root);
      for (const s of slots) root.append(box('ph-slot', s.center.x, s.center.y, 1));
      const centers = new Map(slots.map((s) => [s.id, s.center]));
      for (const p of pieces) {
        const at = (p.slot !== null ? centers.get(p.slot) : undefined) ?? p.home;
        root.append(box(p.kind === 'rod' ? 'ph-rod' : 'ph-unit', at.x, at.y, p.kind === 'rod' ? 10 : 1));
      }
    },
    play: (e) => new Promise<void>((resolve) => setTimeout(resolve, DELAY[e.t])),
    onIntent(fn): void {
      cb = fn;
    },
    unmount(): void {
      root?.remove();
      root = null;
      cb = null;
    },
  };
}
