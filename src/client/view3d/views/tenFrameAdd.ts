// ten-frame-add의 3D 뷰(L10). 상태(PieceView·SlotView)를 그리고, 효과(Effect)를 순서대로 재생하고, 끌기를 Action으로 바꾼다.
import type { Action, Effect, PieceView, SlotView, Vec2 } from '../../../logic/activities/contract.js';
import { type BlockItem, type Blocks, createBlocks, PITCH, ROD_LENGTH } from '../blocks.js';
import type { ActivityView, Bounds, Stage } from '../contract.js';
import { createDragTracker, type DragTracker } from '../drag.js';
import { tween } from '../tween.js';

export const MOVE_MS = 250;
export const BUNDLE_MS = 400;
const HIGHLIGHT_MS = 450;
const EQUATION_MS = 600;
const FALLBACK_SLACK_MS = 600; // 프레임이 멈춘 탭에서도 흐름이 막히지 않게 하는 여유
const GRAB_RADIUS_CELLS = 0.75;
const GRAB_RADIUS_PX = 44; // 작은 화면에서도 손가락으로 잡을 수 있는 반경(CSS px)
const DRAG_LIFT = 0.25;
const HIGHLIGHT_LIFT = 0.12;
/** 막대의 홈(frame.ts 규약: 틀 왼쪽 x = -2). 막대는 로직 y 방향으로 길다. */
const ROD_HOME: Vec2 = { x: -2, y: 0.5 };
const UNIT_CAP = 40;
const ROD_CAP = 4;

interface Disp {
  id: string;
  kind: 'unit' | 'rod';
  pos: Vec2;
  target: Vec2;
  anim: { fn: (t: number) => Vec2; elapsed: number; dur: number; to: Vec2 } | null;
  fixed: boolean;
  hidden: boolean;
}

export const grabRadius = (cellPx: number): number => Math.max(GRAB_RADIUS_CELLS, cellPx > 0 ? GRAB_RADIUS_PX / cellPx : GRAB_RADIUS_CELLS);

/** 화면에 꼭 들어와야 하는 범위: 틀·낱개 홈·막대 자리. */
function boundsOf(pieces: PieceView[], slots: SlotView[]): Bounds {
  const pts: Vec2[] = [...slots.map((s) => s.center), ...pieces.map((p) => p.home), ROD_HOME];
  const half = ROD_LENGTH / 2;
  const b: Bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const p of pts) {
    b.minX = Math.min(b.minX, p.x - 0.5);
    b.maxX = Math.max(b.maxX, p.x + 0.5);
    b.minY = Math.min(b.minY, p.y - 0.5);
    b.maxY = Math.max(b.maxY, p.y + 0.5);
  }
  b.minY = Math.min(b.minY, ROD_HOME.y - half - 0.1);
  b.maxY = Math.max(b.maxY, ROD_HOME.y + half + 0.1);
  return b;
}

const same = (a: Vec2, b: Vec2): boolean => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

export function createTenFrameAddView(): ActivityView {
  let stage: Stage | null = null;
  let blocks: Blocks | null = null;
  let tracker: DragTracker | null = null;
  let cb: ((a: Action) => void) | null = null;
  let offFrame: (() => void) | null = null;
  let detach: (() => void) | null = null;

  const disp = new Map<string, Disp>();
  const ghosts = new Map<string, Disp>(); // 묶이면서 사라진 낱개: 묶기 효과가 끝날 때까지 남겨 둔다
  const slotCenters = new Map<string, Vec2>();
  let highlighted: string | null = null;
  let needFresh = true; // reset이 불린 뒤 첫 render는 틀·카메라를 새로 맞춘다
  let dragOffset: Vec2 = { x: 0, y: 0 };
  let waiters: Array<{ done: () => boolean; resolve: () => void }> = [];

  const center = (p: PieceView, slots: Map<string, Vec2>): Vec2 => (p.slot !== null ? slots.get(p.slot) : undefined) ?? p.home;

  function moveTo(d: Disp, to: Vec2, dur = MOVE_MS): void {
    d.target = to;
    stage?.invalidate();
    if (d.anim !== null && same(d.anim.to, to)) return;
    if (same(d.pos, to)) {
      d.pos = { ...to };
      d.anim = null;
      return;
    }
    d.anim = { fn: tween(d.pos, to, dur), elapsed: 0, dur, to };
  }

  function settle(): void {
    const rest: typeof waiters = [];
    for (const w of waiters) {
      if (w.done()) w.resolve();
      else rest.push(w);
    }
    waiters = rest;
  }

  /** 조건이 참이 될 때까지(프레임 기준) 기다린다. 프레임이 멈춰도 maxMs 뒤에는 풀린다. */
  function until(done: () => boolean, maxMs: number): Promise<void> {
    if (done()) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const fallback = setTimeout(finish, maxMs + FALLBACK_SLACK_MS);
      function finish(): void {
        clearTimeout(fallback);
        waiters = waiters.filter((w) => w.resolve !== finish);
        resolve();
      }
      waiters.push({ done, resolve: finish });
    });
  }

  const wait = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const idle = (id: string): boolean => {
    const d = disp.get(id) ?? ghosts.get(id);
    return d === undefined || d.anim === null;
  };

  function frame(dtMs: number): boolean {
    if (blocks === null) return false;
    const dragging = tracker?.active() ?? null;
    const advance = (d: Disp): void => {
      if (d.id === dragging && d.kind === 'unit') return;
      if (d.anim === null) return;
      d.anim.elapsed += dtMs;
      d.pos = d.anim.fn(d.anim.elapsed);
      if (d.anim.elapsed >= d.anim.dur) {
        d.pos = { ...d.anim.to };
        d.anim = null;
      }
    };
    const items: BlockItem[] = [];
    let moving = false;
    for (const d of [...disp.values(), ...ghosts.values()]) {
      advance(d);
      if (d.anim !== null) moving = true;
      if (d.hidden) continue;
      const lift = d.id === dragging ? DRAG_LIFT : d.id === highlighted ? HIGHLIGHT_LIFT : 0;
      items.push({ kind: d.kind, x: d.pos.x, y: d.pos.y, lift, highlight: d.id === highlighted });
    }
    blocks.setItems(items);
    settle();
    return moving || waiters.length > 0; // 움직이는 동안만 계속 그린다
  }

  const pick = (at: Vec2): string | null => {
    const r = grabRadius(stage?.cellPx() ?? 0);
    let best: string | null = null;
    let bestD = Infinity;
    for (const d of disp.values()) {
      if (d.fixed || d.kind !== 'unit' || d.hidden) continue;
      const dist = Math.hypot(at.x - d.pos.x, at.y - d.pos.y);
      if (dist <= r && dist < bestD) {
        best = d.id;
        bestD = dist;
      }
    }
    return best;
  };

  /** 놓은 조각을 마지막으로 그려 둔 자리로 돌려보내며 움직임을 시작한다(규칙이 받아들이면 곧 새 자리로 바뀐다). */
  function release(id: string): void {
    const d = disp.get(id);
    if (d !== undefined) moveTo(d, d.target);
  }

  function attach(s: Stage): void {
    const canvas = s.canvas;
    const at = (e: PointerEvent): Vec2 => s.toLogic(e.clientX, e.clientY);
    const onDown = (e: PointerEvent): void => {
      if (tracker === null || e.button !== 0) return; // 마우스의 오른쪽·가운데 버튼은 끌기가 아니다
      const was = tracker.active();
      tracker.down(e.pointerId, at(e));
      const id = tracker.active();
      if (was !== null || id === null) return;
      const d = disp.get(id);
      if (d === undefined) return;
      const p = at(e);
      dragOffset = { x: d.pos.x - p.x, y: d.pos.y - p.y };
      d.anim = null;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // 포인터 포획을 못 해도 끌기는 된다
      }
      e.preventDefault();
      s.invalidate();
    };
    const onMove = (e: PointerEvent): void => {
      if (tracker === null) return;
      const p = at(e);
      tracker.move(e.pointerId, p);
      const id = tracker.active();
      const pos = tracker.position();
      const d = id === null ? undefined : disp.get(id);
      // 두 번째 손가락의 move는 tracker가 무시하므로 위치는 첫 손가락의 마지막 값 그대로다.
      if (d !== undefined && pos !== null) {
        d.pos = { x: pos.x + dragOffset.x, y: pos.y + dragOffset.y };
        s.invalidate();
      }
    };
    const onUp = (e: PointerEvent): void => {
      const res = tracker?.up(e.pointerId, at(e));
      if (res === null || res === undefined) return;
      release(res.pieceId);
      s.invalidate();
      cb?.({ t: 'drop', pieceId: res.pieceId, at: { x: res.at.x + dragOffset.x, y: res.at.y + dragOffset.y } });
    };
    const onCancel = (e: PointerEvent): void => {
      const id = tracker?.cancel(e.pointerId);
      if (id !== null && id !== undefined) {
        release(id);
        s.invalidate();
      }
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    detach = () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
    };
  }

  function clearAll(): void {
    for (const w of [...waiters]) w.resolve(); // 이전 문제의 효과를 기다리던 것은 풀어 준다
    waiters = [];
    disp.clear();
    ghosts.clear();
    highlighted = null;
    tracker = createDragTracker(pick);
  }

  return {
    mount(s): void {
      stage = s;
      blocks = createBlocks(s.scene, { unitCap: UNIT_CAP, rodCap: ROD_CAP, shadows: true });
      tracker = createDragTracker(pick);
      offFrame = s.onFrame(frame);
      attach(s);
    },

    render(pieces, slots): void {
      if (stage === null || blocks === null) return;
      const centers = new Map(slots.map((sl) => [sl.id, sl.center]));
      slotCenters.clear();
      for (const [k, v] of centers) slotCenters.set(k, v);

      const now = new Set(pieces.map((p) => p.id));
      const removedUnits = [...disp.values()].filter((d) => !now.has(d.id) && d.kind === 'unit');
      const fresh = needFresh; // 새 문제인지는 추측하지 않고 reset 신호로만 안다
      needFresh = false;
      if (fresh) {
        blocks.setSlots(slots.map((sl) => sl.center));
        stage.fit(boundsOf(pieces, slots));
      } else {
        for (const d of removedUnits) {
          ghosts.set(d.id, d);
          disp.delete(d.id);
        }
      }
      for (const p of pieces) {
        const to = center(p, centers);
        const d = disp.get(p.id);
        if (d === undefined) {
          const bundling = !fresh && p.kind === 'rod';
          disp.set(p.id, { id: p.id, kind: p.kind, pos: { ...to }, target: { ...to }, anim: null, fixed: p.fixed, hidden: bundling });
        } else {
          d.fixed = p.fixed;
          if (tracker?.active() === p.id) d.target = to;
          else moveTo(d, to);
        }
      }
      stage.invalidate();
    },

    reset(): void {
      clearAll();
      needFresh = true;
      stage?.invalidate();
    },

    async play(e: Effect): Promise<void> {
      if (stage === null) return;
      switch (e.t) {
        case 'snap': {
          const d = disp.get(e.pieceId) ?? ghosts.get(e.pieceId);
          const to = slotCenters.get(e.slot);
          if (d === undefined || to === undefined) return;
          if (tracker?.active() !== e.pieceId) moveTo(d, to);
          await until(() => idle(e.pieceId), MOVE_MS);
          return;
        }
        case 'return':
          await until(() => idle(e.pieceId), MOVE_MS);
          return;
        case 'bundle': {
          const rod = disp.get(e.rodId);
          if (rod === undefined) return;
          const lineStart = rod.target.y - (e.pieceIds.length - 1) / 2;
          e.pieceIds.forEach((id, i) => {
            const g = ghosts.get(id);
            if (g !== undefined) moveTo(g, { x: rod.target.x, y: lineStart + i * PITCH }, BUNDLE_MS);
          });
          await until(() => e.pieceIds.every(idle), BUNDLE_MS);
          for (const id of e.pieceIds) ghosts.delete(id);
          rod.hidden = false;
          stage?.invalidate();
          return;
        }
        case 'countTogether': {
          for (const id of e.highlight) {
            highlighted = id;
            stage.invalidate();
            await wait(HIGHLIGHT_MS);
          }
          highlighted = null;
          stage?.invalidate();
          return;
        }
        case 'showEquation':
          await wait(EQUATION_MS);
          return;
        default:
          return;
      }
    },

    onIntent(fn): void {
      cb = fn;
    },

    piecePos(id): Vec2 | null {
      const d = disp.get(id) ?? ghosts.get(id);
      return d === undefined || d.hidden ? null : { ...d.pos }; // 묶이는 동안의 막대처럼 아직 안 보이는 것은 없는 것으로 본다
    },

    unmount(): void {
      offFrame?.();
      detach?.();
      blocks?.dispose();
      for (const w of waiters) w.resolve();
      waiters = [];
      disp.clear();
      ghosts.clear();
      stage = null;
      blocks = null;
      tracker = null;
      cb = null;
      highlighted = null;
    },
  };
}
