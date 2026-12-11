// 평평한 SVG 그림: place-value-build의 그림 문제(막대와 점)와 to-equation(둥근 칸 3개 + "+" "=" 와 숫자·?)이 쓴다. 3D 무대 위에 덮고, 장식은 넣지 않는다.
import type { PictureScene, PieceView } from '../../../logic/activities/contract.js';
import { ROD_HALF, ROD_LENGTH, UNIT_RADIUS } from '../../../logic/activities/geometry.js';
import { COLORS } from '../blocks.js';

export interface PictureShape {
  id: string;
  kind: 'rod' | 'unit';
  x: number;
  y: number;
  /** 덜어 낼 조각(빼기 그림): 옅게 그리고 빗금을 친다 */
  struck?: true;
}

const MARGIN = 0.8;
const SVG_NS = 'http://www.w3.org/2000/svg';
export const BACKGROUND = '#fbf9f4';
const INK = '#8c6a1a';
const STRUCK_OPACITY = 0.35;
const STRIKE_W = 0.08;

/** 조각의 채움 투명도: 빗금 친 조각은 옅게 그리되, 같이 세기로 강조 중이면 한 가지 색으로 또렷하게(1) 둔다. */
export const pieceOpacity = (struck: boolean, active: boolean): number => (struck && !active ? STRUCK_OPACITY : 1);

export const pictureShapes = (pieces: PieceView[]): PictureShape[] => pieces.map((p) => ({ id: p.id, kind: p.kind, x: p.home.x, y: p.home.y, ...(p.takenAway === true ? { struck: true as const } : {}) }));

const BOX_RADIUS = 0.9;
const BOX_STROKE = '#c9b98f';
const BOX_STROKE_W = 0.1;
const BOX_ACTIVE_W = 0.3;

/** 둥근 네모 path(svg의 rect를 쓰지 않는다: 그림의 막대 수를 rect 수로 센다) */
export function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

/** 그림이 모두 들어오는 viewBox(로직 좌표). 그림이 없으면 null. scene이 있으면 칸·글자 범위도 담는다. */
export function pictureViewBox(shapes: PictureShape[], scene: PictureScene | null = null): { x: number; y: number; w: number; h: number } | null {
  if (shapes.length === 0) return null;
  const half = (s: PictureShape): { hx: number; hy: number } => (s.kind === 'rod' ? { hx: ROD_HALF, hy: ROD_LENGTH / 2 } : { hx: UNIT_RADIUS, hy: UNIT_RADIUS });
  const ex = scene?.extent;
  const minX = Math.min(...shapes.map((s) => s.x - half(s).hx), ...(ex ? [ex.x] : [])) - MARGIN;
  const maxX = Math.max(...shapes.map((s) => s.x + half(s).hx), ...(ex ? [ex.x + ex.w] : [])) + MARGIN;
  const minY = Math.min(...shapes.map((s) => s.y - half(s).hy), ...(ex ? [ex.y] : [])) - MARGIN;
  const maxY = Math.max(...shapes.map((s) => s.y + half(s).hy), ...(ex ? [ex.y + ex.h] : [])) + MARGIN;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** 다시 그려야 하는지 가리는 열쇠: 조각 id와 칸·글자 내용 */
export const sceneKey = (shapes: PictureShape[], scene: PictureScene | null): string =>
  shapes.map((s) => s.id + (s.struck === true ? '*' : '')).join(',') + (scene === null ? '' : '|' + scene.texts.map((t) => `${t.id}=${t.text}`).join(','));

/** 접시 칸(곱하기 그림, pieces가 'p{i}u')의 모양 */
const PLATE_BOX = /^p\d+u$/;

/**
 * 강조 id가 이 칸을 굵게 할지. 접시 칸('p{i}u')은 접시 단위 강조(id가 정확히 'p{i}u')일 때만 굵어진다 — 점 하나('p{i}u{j}')를 셀 때는 점만 칠한다.
 * 덧셈·뺄셈 칸('a'·'b')은 그 칸 조각들의 앞부분이라 접두사로 맞춘다. 빈 문자열은 조각 없는 칸(합)이라 늘 꺼 둔다.
 */
export function boxActive(boxPieces: string, id: string | null): boolean {
  if (id === null || boxPieces === '') return false;
  return PLATE_BOX.test(boxPieces) ? id === boxPieces : id.startsWith(boxPieces);
}

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export interface PictureOverlay {
  /** 그림을 새로 그린다(같은 조각·같은 칸·글자면 그대로 둔다). */
  show(pieces: PieceView[], scene?: PictureScene | null): void;
  hide(): void;
  /** 한 조각만 강조한다(null이면 모두 끈다). */
  highlight(id: string | null): void;
  dispose(): void;
}

export function createPictureOverlay(host: HTMLElement): PictureOverlay {
  let svg: SVGSVGElement | null = null;
  let drawn = '';
  const fills = new Map<string, { el: SVGElement; base: string; struck: boolean }>();
  const boxes: Array<{ el: SVGElement; pieces: string }> = [];

  const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };

  function drawScene(root: SVGSVGElement, scene: PictureScene): void {
    boxes.length = 0;
    for (const b of scene.boxes) {
      const path = el('path', { d: roundedRectPath(b.x, b.y, b.w, b.h, b.radius ?? BOX_RADIUS), fill: 'none', stroke: BOX_STROKE, 'stroke-width': BOX_STROKE_W, 'data-testid': `picture-box-${b.id}` });
      root.append(path);
      boxes.push({ el: path, pieces: b.pieces });
    }
    for (const t of scene.texts) {
      const text = el('text', { x: t.x, y: t.y, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': t.size, 'font-weight': 700, fill: INK, 'data-testid': `picture-text-${t.id}` });
      text.textContent = t.text;
      root.append(text);
    }
  }

  function draw(shapes: PictureShape[], scene: PictureScene | null): SVGSVGElement | null {
    const box = pictureViewBox(shapes, scene);
    if (box === null) return null;
    const root = el('svg', {
      class: 'picture-overlay',
      viewBox: `${box.x} ${box.y} ${box.w} ${box.h}`,
      role: 'img',
      'aria-label': scene === null ? '막대와 낱개 그림' : '앞 수, 뒤 수, 합의 막대와 낱개 그림',
      'data-testid': 'picture',
    });
    fills.clear();
    boxes.length = 0;
    if (scene !== null) drawScene(root, scene);
    for (const s of shapes) {
      const g = el('g', { 'data-piece': s.id });
      const base = s.kind === 'rod' ? COLORS.rod : COLORS.unit;
      if (s.kind === 'rod') {
        const body = el('rect', { x: s.x - ROD_HALF, y: s.y - ROD_LENGTH / 2, width: ROD_HALF * 2, height: ROD_LENGTH, rx: 0.12, fill: css(base), stroke: INK, 'stroke-width': 0.05 });
        g.append(body);
        fills.set(s.id, { el: body, base: css(base), struck: s.struck === true });
        for (let i = 1; i < 10; i++) {
          const y = s.y - ROD_LENGTH / 2 + (ROD_LENGTH * i) / 10;
          g.append(el('line', { x1: s.x - ROD_HALF, x2: s.x + ROD_HALF, y1: y, y2: y, stroke: INK, 'stroke-width': 0.04, 'stroke-opacity': 0.5 }));
        }
      } else {
        const dot = el('circle', { cx: s.x, cy: s.y, r: UNIT_RADIUS, fill: css(base), stroke: INK, 'stroke-width': 0.05 });
        g.append(dot);
        fills.set(s.id, { el: dot, base: css(base), struck: s.struck === true });
      }
      if (s.struck === true) {
        // 덜어 낼 조각: 옅게 하고 조각을 가로지르는 사선(／) 하나
        const { el: shape } = fills.get(s.id) as { el: SVGElement };
        shape.setAttribute('fill-opacity', String(STRUCK_OPACITY));
        const hx = s.kind === 'rod' ? ROD_HALF : UNIT_RADIUS;
        const hy = s.kind === 'rod' ? ROD_LENGTH / 2 : UNIT_RADIUS;
        g.append(el('line', { x1: s.x - hx, y1: s.y + hy, x2: s.x + hx, y2: s.y - hy, stroke: INK, 'stroke-width': STRIKE_W, 'data-strike': s.id }));
      }
      root.append(g);
    }
    return root;
  }

  return {
    show(pieces, scene = null): void {
      const shapes = pictureShapes(pieces);
      const key = sceneKey(shapes, scene);
      if (svg !== null && key === drawn) return;
      svg?.remove();
      svg = draw(shapes, scene);
      drawn = key;
      if (svg !== null) host.append(svg);
    },
    hide(): void {
      svg?.remove();
      svg = null;
      drawn = '';
      fills.clear();
      boxes.length = 0;
    },
    highlight(id): void {
      for (const [k, f] of fills) {
        f.el.setAttribute('fill', k === id ? css(COLORS.highlight) : f.base);
        if (f.struck) f.el.setAttribute('fill-opacity', String(pieceOpacity(true, k === id))); // 강조 중인 빗금 조각은 또렷하게(빗금은 그대로)
      }
      for (const b of boxes) {
        const active = boxActive(b.pieces, id);
        b.el.setAttribute('stroke', active ? INK : BOX_STROKE);
        b.el.setAttribute('stroke-width', String(active ? BOX_ACTIVE_W : BOX_STROKE_W));
      }
    },
    dispose(): void {
      svg?.remove();
      svg = null;
      fills.clear();
      boxes.length = 0;
    },
  };
}
