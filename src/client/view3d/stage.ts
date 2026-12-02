// 3D 무대(L10): 고정 카메라, 조명 하나(그림자 1장), DPR 상한. 물리 엔진 없음.
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShadowMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Vec2 } from '../../logic/activities/contract.js';
import { createFpsMeter } from '../probe/fpsMeter.js';
import { BLOCK_CENTER_Y, COLORS, UNIT_SIZE } from './blocks.js';
import type { Bounds, Stage } from './contract.js';

export type { Bounds } from './contract.js';

export interface StageOptions {
  maxDpr?: number;
  shadows?: boolean;
  antialias?: boolean;
}

export function effectiveDpr(deviceDpr: number, maxDpr: number): number {
  const d = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  return Math.min(d, maxDpr);
}

const FOV = 40;
/** 목표점에서 카메라 쪽 방향(위에서 약 57도로 내려다본다) */
const TILT = new Vector3(0, 0.84, 0.54).normalize();
const FIT_MARGIN = 0.96;
const FIT_HEIGHTS = [0, UNIT_SIZE];
const PLANE = new Plane(new Vector3(0, 1, 0), -BLOCK_CENTER_Y);

/** 범위가 화면(NDC ±FIT_MARGIN)에 가장 크게 들어오는 거리를 찾아 카메라를 놓는다. 순수 계산이다. */
export function frameCamera(camera: PerspectiveCamera, b: Bounds): void {
  const target = new Vector3((b.minX + b.maxX) / 2, BLOCK_CENTER_Y, (b.minY + b.maxY) / 2);
  const corners: Vector3[] = [];
  for (const x of [b.minX, b.maxX]) for (const y of [b.minY, b.maxY]) for (const h of FIT_HEIGHTS) corners.push(new Vector3(x, h, y));
  const place = (dist: number): void => {
    camera.position.copy(target).addScaledVector(TILT, dist);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
  };
  const fits = (dist: number): boolean => {
    place(dist);
    return corners.every((c) => {
      const p = c.clone().project(camera);
      return Math.abs(p.x) <= FIT_MARGIN && Math.abs(p.y) <= FIT_MARGIN;
    });
  };
  let lo = 1;
  let hi = 600;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  place(hi);
}

export function toNdcPoint(camera: PerspectiveCamera, p: Vec2): { x: number; y: number } {
  const v = new Vector3(p.x, BLOCK_CENTER_Y, p.y).project(camera);
  return { x: v.x, y: v.y };
}

export function toLogicPoint(camera: PerspectiveCamera, ndcX: number, ndcY: number): Vec2 {
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2(ndcX, ndcY), camera);
  const hit = ray.ray.intersectPlane(PLANE, new Vector3());
  return hit === null ? { x: 0, y: 0 } : { x: hit.x, y: hit.z };
}

const FPS_WINDOW_MS = 500;

export function createStage(canvas: HTMLCanvasElement, opts: StageOptions = {}): Stage {
  const maxDpr = opts.maxDpr ?? 2;
  const shadows = opts.shadows ?? true;
  const antialias = opts.antialias ?? true;

  const renderer = new WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(effectiveDpr(window.devicePixelRatio || 1, maxDpr));
  renderer.setClearColor(new Color(COLORS.bg));
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 1000);
  scene.add(new AmbientLight(0xffffff, 1.0));
  const sun = new DirectionalLight(0xffffff, 2.3);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun, sun.target);
  // 배경색은 renderer의 clearColor가 맡고, 바닥은 그림자만 받는다(조명 때문에 배경이 어두워지지 않게).
  const ground = new Mesh(new PlaneGeometry(120, 120), new ShadowMaterial({ opacity: 0.18 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = shadows;
  scene.add(ground);

  let bounds: Bounds = { minX: -5, maxX: 5, minY: -5, maxY: 5 };
  const layout = (): void => {
    frameCamera(camera, bounds);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const r = Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / 2 + 2;
    sun.position.set(cx + 4, 12, cy + 6);
    sun.target.position.set(cx, 0, cy);
    const sc = sun.shadow.camera;
    sc.left = -r;
    sc.right = r;
    sc.top = r;
    sc.bottom = -r;
    sc.near = 1;
    sc.far = 40;
    sc.updateProjectionMatrix();
  };
  const resize = (): void => {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    layout();
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  const frameCbs = new Set<(dtMs: number) => void>();
  const meter = { m: createFpsMeter(), start: 0, shown: 0 };
  let raf = 0;
  let last = 0;
  let disposed = false;
  const loop = (now: number): void => {
    if (disposed) return;
    const dt = last === 0 ? 0 : Math.min(100, now - last); // 탭이 멈췄다 돌아와도 한 번에 튀지 않게
    last = now;
    for (const cb of [...frameCbs]) cb(dt);
    renderer.render(scene, camera);
    meter.m.tick(now);
    if (meter.start === 0) meter.start = now;
    if (now - meter.start >= FPS_WINDOW_MS) {
      const s = meter.m.summary();
      if (s.frames > 0) meter.shown = s.avg;
      meter.m = createFpsMeter();
      meter.start = 0;
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  const rect = (): DOMRect => canvas.getBoundingClientRect();
  const toClient = (x: number, y: number): [number, number] => {
    const n = toNdcPoint(camera, { x, y });
    const r = rect();
    return [r.left + ((n.x + 1) / 2) * r.width, r.top + ((1 - n.y) / 2) * r.height];
  };

  return {
    canvas,
    scene,
    toLogic(clientX, clientY): Vec2 {
      const r = rect();
      const w = Math.max(1, r.width);
      const h = Math.max(1, r.height);
      return toLogicPoint(camera, ((clientX - r.left) / w) * 2 - 1, -(((clientY - r.top) / h) * 2 - 1));
    },
    toClient,
    cellPx(): number {
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      const a = toClient(cx, cy);
      const b = toClient(cx + 1, cy);
      const c = toClient(cx, cy + 1);
      return Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
    },
    fit(b): void {
      bounds = b;
      layout();
    },
    onFrame(cb): () => void {
      frameCbs.add(cb);
      return () => frameCbs.delete(cb);
    },
    fps: () => meter.shown,
    dispose(): void {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      frameCbs.clear();
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          const m = o.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
