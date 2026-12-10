// 블록 활동 공통 3D 뷰(L10). 상태(PieceView·SlotView)를 그리고, 효과(Effect)를 순서대로 재생하고, 포인터 입력을 Action으로 바꾼다.
// 활동마다 다른 것(화면 범위, 조작 방식, 더미 누르기, 고정 조각 누르기)은 BlockViewConfig로 받는다.
import type { Action, Effect, PieceView, PlateView, SceneRect, SlotView, Vec2 } from '../../../logic/activities/contract.js';
import { RIVER_ZONE } from '../../../logic/activities/riverCore.js';
import { type BlockItem, type Blocks, createBlocks, PITCH, ROD_LENGTH } from '../blocks.js';
import { type ActivityView, type Bounds, FLASH_MS, HIGHLIGHT_MS, type Stage } from '../contract.js';
import { createDragTracker, type DragTracker } from '../drag.js';
import { tween } from '../tween.js';

export const MOVE_MS = 250;
export const BUNDLE_MS = 400;
/** 풀린 막대의 낱개 10개가 막대 자리(PieceView.from)에서 칸으로 가는 시간(ms). 1초 안의 시간 기반 보간, 소리 없음. */
export const UNBUNDLE_MS = 600;
export { HIGHLIGHT_MS };
const EQUATION_MS = 600;
const FALLBACK_SLACK_MS = 600; // 프레임이 멈춘 탭에서도 흐름이 막히지 않게 하는 여유
const GRAB_RADIUS_CELLS = 0.75;
const GRAB_RADIUS_PX = 44; // 작은 화면에서도 손가락으로 잡을 수 있는 반경(CSS px)
const DRAG_LIFT = 0.25;
const HIGHLIGHT_LIFT = 0.12;
const TAP_SLOP_CELLS = 0.6; // 누른 자리에서 이만큼 안에서 떼면 누르기(tap)다
const PILE_MARGIN = 0.5;
const UNIT_CAP = 40;
const ROD_CAP = 4;
const BAND_MARGIN = 0.6; // 강 판이 강 칸 바깥 사각형보다 넓은 여유(칸)
const PLATE_PREFIX = 'plate:'; // 접시 단위 강조 id(`plate:{i}`, `plate:ref`): 그 접시(칸의 zone)에 든 블록 전부와 원판 테두리를 강조한다

interface Disp {
  id: string;
  kind: 'unit' | 'rod';
  pos: Vec2;
  target: Vec2;
  home: Vec2; // 공급대 같은 제 자리: 칸에서 쫓겨난 조각이 돌아갈 곳
  anim: { fn: (t: number) => Vec2; elapsed: number; dur: number; to: Vec2 } | null;
  fixed: boolean;
  tone: BlockItem['tone'];
  hidden: boolean;
  slot: string | null; // 접시 단위 강조에서 이 조각이 든 접시(칸의 zone)를 찾는다
}

export const grabRadius = (cellPx: number): number => Math.max(GRAB_RADIUS_CELLS, cellPx > 0 ? GRAB_RADIUS_PX / cellPx : GRAB_RADIUS_CELLS);

/** 점들(블록 중심)이 칸 반 개 여유로 들어오는 범위 */
export function boundsOfPoints(pts: Vec2[]): Bounds {
  const b: Bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const p of pts) {
    b.minX = Math.min(b.minX, p.x - 0.5);
    b.maxX = Math.max(b.maxX, p.x + 0.5);
    b.minY = Math.min(b.minY, p.y - 0.5);
    b.maxY = Math.max(b.maxY, p.y + 0.5);
  }
  return b;
}

/** 막대는 로직 y 방향으로 길다: 막대 중심이 (x, y)일 때 그 길이만큼 위아래로 범위를 넓힌다. */
export function includeRod(b: Bounds, rod: Vec2): Bounds {
  const half = ROD_LENGTH / 2;
  return { ...b, minY: Math.min(b.minY, rod.y - half - 0.1), maxY: Math.max(b.maxY, rod.y + half + 0.1) };
}

/** 사각형(x, y = 왼쪽 위)들이 들어오도록 범위를 넓힌다. */
function includeRects(b: Bounds, rects: SceneRect[]): Bounds {
  return rects.reduce(
    (acc, r) => ({ minX: Math.min(acc.minX, r.x), maxX: Math.max(acc.maxX, r.x + r.w), minY: Math.min(acc.minY, r.y), maxY: Math.max(acc.maxY, r.y + r.h) }),
    b,
  );
}

/** 강의 파란 판: zone 'river' 칸들의 바깥 사각형(칸 가장자리 = 중심 ± 칸 반 개)에 BAND_MARGIN씩 여유를 둔 판. 강 칸이 없으면 null. */
export function riverBand(slots: SlotView[]): SceneRect | null {
  const river = slots.filter((s) => s.zone === RIVER_ZONE);
  if (river.length === 0) return null;
  const xs = river.map((s) => s.center.x);
  const ys = river.map((s) => s.center.y);
  const pad = PITCH / 2 + BAND_MARGIN;
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
}

/** 조각의 뷰 색: 센 것(counted) > 덜어 낸 것(takenAway) > 옮겨서 더한 것(added). */
const toneOf = (p: PieceView): BlockItem['tone'] => (p.counted === true ? 'counted' : p.takenAway === true ? 'taken' : p.added === true ? 'added' : undefined);

export interface BlockViewConfig {
  /** 화면에 꼭 들어와야 하는 범위 */
  bounds(pieces: PieceView[], slots: SlotView[]): Bounds;
  /** 'tap'이면 낱개를 끌지 않고 누르면 { t: 'tap' }을 보낸다. 기본은 끌기. */
  interaction?: 'drag' | 'tap';
  /** 더미 조각이면 어느 쪽인지. 더미를 누르면 { t: 'answer', value: 쪽 }을 보낸다(끌기·누르기 방식과 무관). */
  pileOf?: (pieceId: string) => 'left' | 'right' | null;
  /** 고정 조각(막대)도 누를 수 있으면 참. 끌기로 못 잡은 자리에 이런 조각이 있으면 누르고 떼어 { t: 'tap' }을 보낸다(막대는 길이 어디든). */
  tappable?: (pieceId: string) => boolean;
  /**
   * 원판(마지막 render의 plates) 안 누르기: 원판 id → 그 접시를 대신하는 조각 id(없으면 null). 블록 가까이가 아니어도 원판 안이면 그 조각의 { t: 'tap' }을 보낸다.
   * 끌 조각·누를 조각(tappable)을 잡지 못한 자리에서만 본다. 뛰어 세기만 쓴다(다른 활동의 끌기는 그대로).
   */
  tapPlate?: (plateId: string) => string | null;
}

const same = (a: Vec2, b: Vec2): boolean => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

export function createBlockView(config: BlockViewConfig): ActivityView {
  const tapMode = config.interaction === 'tap';
  let stage: Stage | null = null;
  let blocks: Blocks | null = null;
  let tracker: DragTracker | null = null;
  let cb: ((a: Action) => void) | null = null;
  let offFrame: (() => void) | null = null;
  let detach: (() => void) | null = null;

  const disp = new Map<string, Disp>();
  const ghosts = new Map<string, Disp>(); // 묶이면서 사라진 낱개: 묶기 효과가 끝날 때까지 남겨 둔다
  const slotCenters = new Map<string, Vec2>();
  const slotZones = new Map<string, string>();
  let plates: PlateView[] = []; // 마지막 render의 원판(강조가 바뀌면 테두리만 다시 그린다)
  let highlighted: ReadonlySet<string> | null = null;
  let touchCb: (() => void) | null = null;
  let needFresh = true; // reset이 불린 뒤 첫 render는 틀·카메라를 새로 맞춘다
  let dragOffset: Vec2 = { x: 0, y: 0 };
  /** 누르는 중인 포인터: 낱개(tap 방식) 또는 더미. 손가락이 별로 움직이지 않고 떼면 입력이 된다. */
  let pending: { pointerId: number; at: Vec2; piece?: string; side?: 'left' | 'right' } | null = null;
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
  /** 강조 중인가: 조각 id 자체, 또는 조각이 든 접시의 강조 id(`plate:{i}`) */
  const lit = (d: Disp): boolean => {
    if (highlighted === null) return false;
    if (highlighted.has(d.id)) return true;
    const zone = d.slot === null ? undefined : slotZones.get(d.slot);
    return zone !== undefined && zone.startsWith(PLATE_PREFIX) && highlighted.has(zone);
  };

  function drawPlates(): void {
    blocks?.setPlates(plates.map((p) => ({ center: p.center, radius: p.radius, tone: p.tone, highlight: highlighted?.has(p.id) === true })));
  }

  /** 강조를 바꾼다. 원판이 있으면 테두리도 다시 그린다. */
  function setHighlight(next: ReadonlySet<string> | null): void {
    highlighted = next;
    if (plates.length > 0) drawPlates();
    stage?.invalidate();
  }

  const idle = (id: string): boolean => {
    const d = disp.get(id) ?? ghosts.get(id);
    return d === undefined || d.anim === null;
  };

  function frame(dtMs: number): boolean {
    if (blocks === null) return false;
    const dragging = tracker?.active() ?? null;
    const advance = (d: Disp): void => {
      if (d.id === dragging) return;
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
      const on = lit(d);
      const lift = d.id === dragging ? DRAG_LIFT : on ? HIGHLIGHT_LIFT : 0;
      items.push({ kind: d.kind, x: d.pos.x, y: d.pos.y, lift, highlight: on, ...(d.tone !== undefined ? { tone: d.tone } : {}) });
    }
    blocks.setItems(items);
    settle();
    return moving || waiters.length > 0; // 움직이는 동안만 계속 그린다
  }

  /** 누른 자리에서 잡기 반경 안의 가장 가까운 조각(ok인 것만) */
  const nearest = (at: Vec2, ok: (d: Disp) => boolean): string | null => {
    const r = grabRadius(stage?.cellPx() ?? 0);
    let best: string | null = null;
    let bestD = Infinity;
    for (const d of disp.values()) {
      if (d.hidden || !ok(d)) continue;
      // 막대는 길이 어디를 잡아도 된다(가운데에서 막대 반 길이까지는 거리 0)
      const along = d.kind === 'rod' ? Math.max(0, Math.abs(at.y - d.pos.y) - ROD_LENGTH / 2) : Math.abs(at.y - d.pos.y);
      const dist = Math.hypot(at.x - d.pos.x, along);
      if (dist <= r && dist < bestD) {
        best = d.id;
        bestD = dist;
      }
    }
    return best;
  };
  const pick = (at: Vec2): string | null => nearest(at, (d) => !d.fixed);
  const pickTappable = (at: Vec2): string | null => (config.tappable === undefined ? null : nearest(at, (d) => config.tappable?.(d.id) === true));
  /** 누른 자리가 든 원판이 대신하는 조각(보이는 조각만). 원판 반지름은 마지막 render의 그린 값 그대로다. */
  const plateTapAt = (at: Vec2): string | null => {
    if (config.tapPlate === undefined) return null;
    for (const p of plates) {
      if (Math.hypot(at.x - p.center.x, at.y - p.center.y) > p.radius) continue;
      const id = config.tapPlate(p.id);
      const d = id === null ? undefined : disp.get(id);
      if (d !== undefined && !d.hidden) return d.id;
    }
    return null;
  };

  /** 누른 자리가 더미(조각들의 바깥 사각형 + 여유) 안이면 그 쪽 */
  const pileAt = (at: Vec2): 'left' | 'right' | null => {
    if (config.pileOf === undefined) return null;
    const box = { left: [Infinity, -Infinity, Infinity, -Infinity], right: [Infinity, -Infinity, Infinity, -Infinity] };
    for (const d of disp.values()) {
      const side = config.pileOf(d.id);
      if (side === null || d.hidden) continue;
      const b = box[side];
      b[0] = Math.min(b[0] as number, d.pos.x);
      b[1] = Math.max(b[1] as number, d.pos.x);
      b[2] = Math.min(b[2] as number, d.pos.y);
      b[3] = Math.max(b[3] as number, d.pos.y);
    }
    for (const side of ['left', 'right'] as const) {
      const [x0, x1, y0, y1] = box[side] as number[];
      const m = 0.5 + PILE_MARGIN;
      if (at.x >= (x0 as number) - m && at.x <= (x1 as number) + m && at.y >= (y0 as number) - m && at.y <= (y1 as number) + m) return side;
    }
    return null;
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
      touchCb?.();
      const p = at(e);
      if (pending !== null) return; // 한 번에 손가락 하나
      if (tapMode) {
        const piece = pick(p);
        if (piece !== null) {
          pending = { pointerId: e.pointerId, at: p, piece };
          e.preventDefault();
          return;
        }
      } else {
        const was = tracker.active();
        tracker.down(e.pointerId, p);
        if (was !== null) return;
      }
      const id = tapMode ? null : tracker.active();
      if (id === null) {
        const tapped = pickTappable(p) ?? plateTapAt(p); // 끌 수 없는 조각(막대) 또는 원판 누르기: 떼는 자리가 가까우면 tap
        if (tapped !== null) {
          pending = { pointerId: e.pointerId, at: p, piece: tapped };
          e.preventDefault();
          return;
        }
        const side = pileAt(p);
        if (side !== null) pending = { pointerId: e.pointerId, at: p, side };
        return;
      }
      const d = disp.get(id);
      if (d === undefined) return;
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
      if (pending !== null && pending.pointerId === e.pointerId) {
        const start = pending;
        pending = null;
        const q = at(e);
        if (Math.hypot(q.x - start.at.x, q.y - start.at.y) <= TAP_SLOP_CELLS) {
          if (start.piece !== undefined) cb?.({ t: 'tap', pieceId: start.piece });
          else if (start.side !== undefined) cb?.({ t: 'answer', value: start.side });
        }
        return;
      }
      const res = tracker?.up(e.pointerId, at(e));
      if (res === null || res === undefined) return;
      release(res.pieceId);
      s.invalidate();
      cb?.({ t: 'drop', pieceId: res.pieceId, at: { x: res.at.x + dragOffset.x, y: res.at.y + dragOffset.y } });
    };
    const onCancel = (e: PointerEvent): void => {
      if (pending !== null && pending.pointerId === e.pointerId) pending = null;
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
    setHighlight(null);
    pending = null;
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

    render(pieces, slots, _scene, discs): void {
      if (stage === null || blocks === null) return;
      const centers = new Map(slots.map((sl) => [sl.id, sl.center]));
      slotCenters.clear();
      for (const [k, v] of centers) slotCenters.set(k, v);
      slotZones.clear();
      for (const sl of slots) slotZones.set(sl.id, sl.zone);

      const now = new Set(pieces.map((p) => p.id));
      const removed = [...disp.values()].filter((d) => !now.has(d.id)); // 묶여서 사라진 낱개, 공급대로 돌려보낸 조각
      const fresh = needFresh; // 새 문제인지는 추측하지 않고 reset 신호로만 안다
      needFresh = false;
      // 접시 활동(discs가 있다)은 원판과 칸을 render마다 다시 그린다: 같은 문제 안에서 새 접시가 생기고 찬 접시의 색이 바뀐다.
      // 1–3권(discs 없음)은 지금처럼 새 문제의 첫 render에만 칸을 그리고 원판을 지운다. 카메라는 어느 쪽이든 첫 render에만 맞춘다.
      if (fresh || discs !== undefined) {
        plates = discs ?? [];
        const noSlots = new Set(plates.filter((p) => !p.showSlots).map((p) => p.id)); // 칸 표시를 그리지 않는 접시(몇씩 몇 묶음)
        blocks.setSlots(slots.filter((sl) => !noSlots.has(sl.zone)).map((sl) => sl.center));
        drawPlates();
      }
      if (fresh) {
        const band = riverBand(slots);
        const bands = band === null ? [] : [band];
        blocks.setBands(bands);
        stage.fit(includeRects(config.bounds(pieces, slots), bands));
      } else {
        // 막대가 풀려 낱개(from이 있는 새 조각)가 생겼으면, 사라진 막대는 그 낱개들로 바뀐 것이다: 낱개와 겹쳐 그리지 않는다.
        // (unbundle 재생이 앞 효과 때문에 늦게 와도 막대가 남아 보이지 않게. 유령은 unbundle 재생이 지운다.)
        const unbundled = pieces.some((p) => p.from !== undefined && !disp.has(p.id));
        for (const d of removed) {
          if (unbundled && d.kind === 'rod') d.hidden = true;
          ghosts.set(d.id, d);
          disp.delete(d.id);
        }
      }
      for (const p of pieces) {
        const to = center(p, centers);
        const d = disp.get(p.id);
        if (d === undefined) {
          const bundling = !fresh && p.kind === 'rod' && p.fixed; // 묶여서 생긴 막대는 묶기 효과가 끝나야 보인다
          // 풀려서 생긴 낱개는 from(막대 자리)에서 나타나 칸으로 움직인다(칸에서 한 번 번쩍이지 않게 처음 자리부터 from이다)
          const start = !fresh && p.from !== undefined ? p.from : to;
          const nd: Disp = { id: p.id, kind: p.kind, pos: { ...start }, target: { ...start }, home: { ...p.home }, anim: null, fixed: p.fixed, tone: toneOf(p), hidden: bundling, slot: p.slot };
          disp.set(p.id, nd);
          if (start !== to) moveTo(nd, to, UNBUNDLE_MS);
        } else {
          d.fixed = p.fixed;
          d.tone = toneOf(p);
          d.slot = p.slot;
          d.home = { ...p.home };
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

    async play(e: Effect, pace?: (i: number) => Promise<void>): Promise<void> {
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
        case 'return': {
          const gone = ghosts.get(e.pieceId); // 매트에서 쫓겨난(상태에서 사라진) 조각은 제 자리로 간 뒤 없어진다
          if (gone !== undefined) moveTo(gone, gone.home);
          await until(() => idle(e.pieceId), MOVE_MS);
          if (gone !== undefined && ghosts.get(e.pieceId) === gone) {
            ghosts.delete(e.pieceId);
            stage?.invalidate();
          }
          return;
        }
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
        case 'unbundle': {
          // 낱개들은 render 때부터 막대 자리에서 칸으로 움직이고 있다: 막대 유령을 지우고 그 낱개들이 멈출 때까지 기다린다.
          ghosts.delete(e.rodId);
          stage.invalidate();
          await until(() => e.pieceIds.every(idle), UNBUNDLE_MS);
          return;
        }
        case 'countTogether': {
          for (const [i, id] of e.highlight.entries()) {
            setHighlight(new Set([id]));
            await (pace === undefined ? wait(HIGHLIGHT_MS) : pace(i));
          }
          setHighlight(null);
          return;
        }
        case 'highlight': {
          const mine = new Set(e.ids);
          setHighlight(mine);
          await wait(FLASH_MS);
          if (highlighted === mine) setHighlight(null); // 그 사이 다른 강조가 시작됐으면 건드리지 않는다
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

    onTouch(fn): void {
      touchCb = fn;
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
      plates = [];
      stage = null;
      blocks = null;
      tracker = null;
      cb = null;
      touchCb = null;
      highlighted = null;
      pending = null;
    },
  };
}
