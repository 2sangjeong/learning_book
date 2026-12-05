import {
  AmbientLight,
  BoxGeometry,
  DirectionalLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Plane,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  Color,
} from 'three';

/** L10 치수·색을 그대로 쓴다. */
const UNIT = 0.9;
const PITCH = 1.0;
const GRAB_RADIUS = 0.75;
const COLORS = { loose: 0xe9b949, slot: 0xd9d4c7, bg: 0xf6f3ec, drag: 0xc98e1e };
const ROWS = 5;
const COLS = 10;
const BLOCK_Y = UNIT / 2;

export interface SceneOptions {
  maxDpr: number;
  shadows: boolean;
  antialias: boolean;
}

export interface SceneHooks {
  /** requestAnimationFrame 시각(ms)을 그리기 직후에 알린다 */
  onFrame(nowMs: number): void;
  onDragSuccess(): void;
}

export interface ProbeScene {
  readonly canvas: HTMLCanvasElement;
  readonly effectiveDpr: number;
  readonly rendererName: string | null;
  /** 장면을 만든 뒤 첫 프레임까지(performance.now 기준, 페이지 시작부터) */
  firstFrameMs(): number | null;
  dragSuccess(): number;
  dispose(): void;
}

export function effectiveDpr(deviceDpr: number, maxDpr: number): number {
  return Math.min(deviceDpr, maxDpr);
}

function slotCenter(i: number): Vector3 {
  return new Vector3((i - (COLS - 1) / 2) * PITCH, BLOCK_Y, 2.2);
}

export function createProbeScene(host: HTMLElement, opts: SceneOptions, hooks: SceneHooks): ProbeScene {
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, antialias: opts.antialias, powerPreference: 'high-performance' });
  const dpr = effectiveDpr(window.devicePixelRatio || 1, opts.maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(new Color(COLORS.bg));
  renderer.shadowMap.enabled = opts.shadows;
  renderer.shadowMap.type = PCFShadowMap;
  host.appendChild(canvas);

  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : null;

  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);

  scene.add(new AmbientLight(0xffffff, 0.75));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(4, 12, 6);
  sun.castShadow = opts.shadows;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -9;
  sc.right = 9;
  sc.top = 9;
  sc.bottom = -9;
  sc.near = 1;
  sc.far = 30;
  scene.add(sun);

  const ground = new Mesh(new PlaneGeometry(40, 40), new MeshStandardMaterial({ color: COLORS.bg }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // 10칸 틀
  const slotGeo = new PlaneGeometry(UNIT, UNIT);
  const slotMat = new MeshStandardMaterial({ color: COLORS.slot });
  const slots: Vector3[] = [];
  for (let i = 0; i < COLS; i++) {
    const c = slotCenter(i);
    slots.push(c);
    const m = new Mesh(slotGeo, slotMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(c.x, 0.01, c.z);
    m.receiveShadow = true;
    scene.add(m);
  }

  // 낱개 50개 (5줄 x 10), 시간 기반으로 계속 움직인다
  const looseCount = ROWS * COLS;
  const loose = new InstancedMesh(new BoxGeometry(UNIT, UNIT, UNIT), new MeshStandardMaterial({ color: COLORS.loose }), looseCount);
  loose.castShadow = opts.shadows;
  loose.receiveShadow = opts.shadows;
  loose.frustumCulled = false;
  scene.add(loose);
  const mtx = new Matrix4();
  const updateLoose = (t: number): void => {
    for (let i = 0; i < looseCount; i++) {
      const r = Math.floor(i / COLS);
      const c = i % COLS;
      const x = (c - (COLS - 1) / 2) * PITCH + 0.28 * Math.sin(t * 0.0007 + i * 0.9);
      const z = -5.2 + r * PITCH + 0.28 * Math.cos(t * 0.0006 + i * 1.3);
      const y = BLOCK_Y + 0.18 * (1 + Math.sin(t * 0.0009 + i * 0.5));
      mtx.makeTranslation(x, y, z);
      loose.setMatrixAt(i, mtx);
    }
    loose.instanceMatrix.needsUpdate = true;
  };

  // 끌 수 있는 블록 하나
  const dragBlock = new Mesh(new BoxGeometry(UNIT, UNIT, UNIT), new MeshStandardMaterial({ color: COLORS.drag }));
  dragBlock.position.set(0, BLOCK_Y, 4.6);
  dragBlock.castShadow = opts.shadows;
  scene.add(dragBlock);

  function resize(): void {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // 좁은 화면에서는 멀리서 본다(가로 폭 약 11칸이 보이도록)
    const k = Math.max(1, 1.45 / camera.aspect);
    camera.position.set(0, 12 * k, 10.5 * k);
    camera.lookAt(0, 0, -0.4);
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  // Pointer Events: 첫 포인터 하나만 끈다
  const raycaster = new Raycaster();
  const plane = new Plane(new Vector3(0, 1, 0), -BLOCK_Y);
  const ndc = new Vector2();
  const hit = new Vector3();
  const pointOnPlane = (e: PointerEvent): Vector3 | null => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(plane, hit) ? hit.clone() : null;
  };
  let activePointer: number | null = null;
  const grabOffset = new Vector3();
  let successes = 0;

  const onDown = (e: PointerEvent): void => {
    if (activePointer !== null) return;
    const p = pointOnPlane(e);
    if (!p || p.distanceTo(dragBlock.position) > GRAB_RADIUS) return;
    activePointer = e.pointerId;
    grabOffset.copy(dragBlock.position).sub(p);
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerId !== activePointer) return;
    const p = pointOnPlane(e);
    if (p) dragBlock.position.set(p.x + grabOffset.x, BLOCK_Y + 0.25, p.z + grabOffset.z);
  };
  const release = (e: PointerEvent, drop: boolean): void => {
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    dragBlock.position.y = BLOCK_Y;
    if (!drop) return;
    let best: Vector3 | null = null;
    for (const s of slots) {
      const d = Math.hypot(s.x - dragBlock.position.x, s.z - dragBlock.position.z);
      if (d <= GRAB_RADIUS && (!best || d < Math.hypot(best.x - dragBlock.position.x, best.z - dragBlock.position.z))) best = s;
    }
    if (best) {
      dragBlock.position.set(best.x, BLOCK_Y, best.z);
      successes++;
      hooks.onDragSuccess();
    }
  };
  const onUp = (e: PointerEvent): void => release(e, true);
  const onCancel = (e: PointerEvent): void => release(e, false);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);

  // e2e용: 끌 블록과 첫 칸의 화면 좌표(client px)를 알려 준다
  const toClient = (v: Vector3): [number, number] => {
    const p = v.clone().project(camera);
    const r = canvas.getBoundingClientRect();
    return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
  };
  // 주소에 ?e2e=1이 있을 때만 연다. 장면을 다시 만들면 새 것으로 바뀌고, 없앨 때 지운다.
  const win = window as unknown as { __probeDebug?: () => unknown };
  const debugFn = (): unknown => ({ block: toClient(dragBlock.position), slot: toClient(slots[3] as Vector3) });
  const exposeDebug = new URLSearchParams(window.location.search).get('e2e') === '1';
  if (exposeDebug) win.__probeDebug = debugFn;

  let raf = 0;
  let firstFrame: number | null = null;
  let disposed = false;
  const loop = (now: number): void => {
    if (disposed) return;
    updateLoose(now);
    renderer.render(scene, camera);
    if (firstFrame === null) firstFrame = performance.now();
    hooks.onFrame(now);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    canvas,
    effectiveDpr: dpr,
    rendererName,
    firstFrameMs: () => firstFrame,
    dragSuccess: () => successes,
    dispose(): void {
      disposed = true;
      if (win.__probeDebug === debugFn) delete win.__probeDebug;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      scene.traverse((o) => {
        if (o instanceof Mesh || o instanceof InstancedMesh) {
          o.geometry.dispose();
          const m = o.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
