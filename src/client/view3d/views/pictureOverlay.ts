// place-value-build의 그림(picture) 문제: 막대 그림과 점을 평평한 SVG로 보여 준다. 3D 무대 위에 덮고, 장식은 넣지 않는다.
import type { PieceView } from '../../../logic/activities/contract.js';
import { COLORS, ROD_LENGTH } from '../blocks.js';

export interface PictureShape {
  id: string;
  kind: 'rod' | 'unit';
  x: number;
  y: number;
}

const RADIUS = 0.4; // 점 반지름(로직 칸)
const ROD_HALF_WIDTH = 0.45;
const MARGIN = 0.8;
const SVG_NS = 'http://www.w3.org/2000/svg';
export const BACKGROUND = '#fbf9f4';
const INK = '#8c6a1a';

export const pictureShapes = (pieces: PieceView[]): PictureShape[] => pieces.map((p) => ({ id: p.id, kind: p.kind, x: p.home.x, y: p.home.y }));

/** 그림이 모두 들어오는 viewBox(로직 좌표). 그림이 없으면 null. */
export function pictureViewBox(shapes: PictureShape[]): { x: number; y: number; w: number; h: number } | null {
  if (shapes.length === 0) return null;
  const half = (s: PictureShape): { hx: number; hy: number } => (s.kind === 'rod' ? { hx: ROD_HALF_WIDTH, hy: ROD_LENGTH / 2 } : { hx: RADIUS, hy: RADIUS });
  const minX = Math.min(...shapes.map((s) => s.x - half(s).hx)) - MARGIN;
  const maxX = Math.max(...shapes.map((s) => s.x + half(s).hx)) + MARGIN;
  const minY = Math.min(...shapes.map((s) => s.y - half(s).hy)) - MARGIN;
  const maxY = Math.max(...shapes.map((s) => s.y + half(s).hy)) + MARGIN;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export interface PictureOverlay {
  /** 그림을 새로 그린다(같은 조각이면 그대로 둔다). */
  show(pieces: PieceView[]): void;
  hide(): void;
  /** 한 조각만 강조한다(null이면 모두 끈다). */
  highlight(id: string | null): void;
  dispose(): void;
}

export function createPictureOverlay(host: HTMLElement): PictureOverlay {
  let svg: SVGSVGElement | null = null;
  let drawn = '';
  const fills = new Map<string, SVGElement[]>();

  const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };

  function draw(shapes: PictureShape[]): SVGSVGElement | null {
    const box = pictureViewBox(shapes);
    if (box === null) return null;
    const root = el('svg', {
      class: 'picture-overlay',
      viewBox: `${box.x} ${box.y} ${box.w} ${box.h}`,
      role: 'img',
      'aria-label': '막대와 낱개 그림',
      'data-testid': 'picture',
    });
    fills.clear();
    for (const s of shapes) {
      const g = el('g', { 'data-piece': s.id });
      const base = s.kind === 'rod' ? COLORS.rod : COLORS.unit;
      if (s.kind === 'rod') {
        const body = el('rect', { x: s.x - ROD_HALF_WIDTH, y: s.y - ROD_LENGTH / 2, width: ROD_HALF_WIDTH * 2, height: ROD_LENGTH, rx: 0.12, fill: css(base), stroke: INK, 'stroke-width': 0.05 });
        g.append(body);
        fills.set(s.id, [body]);
        for (let i = 1; i < 10; i++) {
          const y = s.y - ROD_LENGTH / 2 + (ROD_LENGTH * i) / 10;
          g.append(el('line', { x1: s.x - ROD_HALF_WIDTH, x2: s.x + ROD_HALF_WIDTH, y1: y, y2: y, stroke: INK, 'stroke-width': 0.04, 'stroke-opacity': 0.5 }));
        }
      } else {
        const dot = el('circle', { cx: s.x, cy: s.y, r: RADIUS, fill: css(base), stroke: INK, 'stroke-width': 0.05 });
        g.append(dot);
        fills.set(s.id, [dot]);
      }
      root.append(g);
    }
    return root;
  }

  const colorOf = (id: string, on: boolean): string => css(on ? COLORS.highlight : id.startsWith('pr') ? COLORS.rod : COLORS.unit);

  return {
    show(pieces): void {
      const shapes = pictureShapes(pieces);
      const key = shapes.map((s) => s.id).join(',');
      if (svg !== null && key === drawn) return;
      svg?.remove();
      svg = draw(shapes);
      drawn = key;
      if (svg !== null) host.append(svg);
    },
    hide(): void {
      svg?.remove();
      svg = null;
      drawn = '';
      fills.clear();
    },
    highlight(id): void {
      for (const [k, list] of fills) for (const e of list) e.setAttribute('fill', colorOf(k, k === id));
    },
    dispose(): void {
      svg?.remove();
      svg = null;
      fills.clear();
    },
  };
}
