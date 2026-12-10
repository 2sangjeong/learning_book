import {
  BoxGeometry,
  CircleGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  type Scene,
} from 'three';
import type { PlateView, SceneRect, Vec2 } from '../../logic/activities/contract.js';
import { PITCH, ROD_LENGTH, UNIT_SIZE } from '../../logic/activities/geometry.js';

/** L10 치수·색(치수는 로직의 geometry.ts가 정본) */
export { PITCH, ROD_LENGTH, UNIT_SIZE };
export const BLOCK_CENTER_Y = UNIT_SIZE / 2;
// added = "옮겨서 더하는 낱개"(PieceView.added)의 색(연두). taken = "덜어 낸 낱개"(PieceView.takenAway)의 옅은 색, river = 강의 차분한 파란 판(3권).
// plate = 접시 원판(4권), plateDone = 찬 접시(색만 바뀐다, 연출 없음), plateRef = 몇의 몇 배의 파란 기준 접시.
// 이 색들은 여기 한 곳에서만 정한다: 나중에 취향에 맞게 바꿀 값이다.
export const COLORS = {
  unit: 0xe9b949,
  rod: 0xc98e1e,
  slot: 0xd9d4c7,
  bg: 0xf6f3ec,
  highlight: 0xf6dc8a,
  added: 0x9bd770,
  taken: 0xf3ead2,
  river: 0xcfe2ee,
  plate: 0xe8e1d2,
  plateDone: 0xd5c7a6,
  plateRef: 0xbcd4ea,
  counted: 0xf4b183, // 뛰어 세기에서 센 접시 원판·막대(연한 살구색)
} as const;

/** 원판 하나(로직 좌표). highlight면 원판 테두리를 강조 색으로 두른다(접시 단위 강조 `plate:{i}`). */
export interface PlateDisc {
  center: Vec2;
  radius: number;
  tone: PlateView['tone'];
  highlight?: boolean;
}

const PLATE_TONE: Record<PlateView['tone'], number> = { open: COLORS.plate, done: COLORS.plateDone, reference: COLORS.plateRef, counted: COLORS.counted };

export interface BlockItem {
  kind: 'unit' | 'rod';
  /** 로직 좌표 중심. 막대는 로직 y 방향으로 길다. */
  x: number;
  y: number;
  /** 바닥에서 띄운 높이 */
  lift?: number;
  highlight?: boolean;
  /** 'added'면 낱개를 연두색, 'taken'이면 옅은 색으로 그린다(막대에는 먹지 않는다). 'counted'는 막대·낱개 모두 센 색. 우선순위: highlight > counted > taken > added > 종류 색 */
  tone?: 'added' | 'taken' | 'counted';
}

/** 블록 하나의 색. highlight > counted(막대·낱개) > taken > added(낱개만) > 종류 색. 한 블록의 tone은 하나이므로 taken과 added가 겹치면 뷰가 taken을 넘긴다. */
export function colorOf(it: Pick<BlockItem, 'kind' | 'highlight' | 'tone'>): number {
  if (it.highlight === true) return COLORS.highlight;
  if (it.tone === 'counted') return COLORS.counted;
  if (it.tone !== undefined && it.kind === 'unit') return COLORS[it.tone];
  return COLORS[it.kind];
}

export interface Blocks {
  setSlots(centers: Vec2[]): void;
  /** 칸 판 아래에 까는 판(강의 파란 띠). 로직 좌표 사각형(x, y = 왼쪽 위). 빈 배열이면 지운다. */
  setBands(rects: SceneRect[]): void;
  /** 칸 판 아래에 까는 접시 원판(4권). 빈 배열이면 지운다. */
  setPlates(discs: PlateDisc[]): void;
  /** 이번 프레임에 그릴 블록 전부. 용량을 넘는 것은 그리지 않는다. */
  setItems(items: BlockItem[]): void;
  dispose(): void;
}

export interface BlocksOptions {
  unitCap: number;
  rodCap: number;
  shadows: boolean;
}

const SLOT_Y = 0.01; // 칸 판의 높이(바닥 위)
const BAND_Y = 0.005; // 강 판의 높이: 바닥과 칸 판 사이
const BAND_CAP = 4;
const PLATE_Y = 0.006; // 원판: 칸 판 아래
const RIM_Y = 0.002; // 강조 테두리: 원판보다 조금 큰 원을 원판 밑에 깐다(원판 바깥으로 띠만 보인다)
const RIM_WIDTH = 0.2;
const PLATE_CAP = 8; // 기준 접시 + 접시 5개
const DISC_SEGMENTS = 48;

/** 낱개·막대·칸·판·원판·원판 테두리 InstancedMesh 하나씩. 로직 (x, y)는 월드 (x, z). */
export function createBlocks(scene: Scene, opts: BlocksOptions): Blocks {
  const white = (color: number): MeshStandardMaterial => new MeshStandardMaterial({ color });
  const units = new InstancedMesh(new BoxGeometry(UNIT_SIZE, UNIT_SIZE, UNIT_SIZE), white(0xffffff), opts.unitCap);
  const rods = new InstancedMesh(new BoxGeometry(UNIT_SIZE, UNIT_SIZE, ROD_LENGTH), white(0xffffff), opts.rodCap);
  const slotCap = 64; // 몇씩 몇 묶음: 접시 5 × 9칸 = 45
  const slotMesh = new InstancedMesh(new PlaneGeometry(UNIT_SIZE, UNIT_SIZE), white(COLORS.slot), slotCap);
  slotMesh.rotation.x = -Math.PI / 2;
  slotMesh.count = 0;
  slotMesh.receiveShadow = opts.shadows;
  for (const m of [units, rods]) {
    m.count = 0;
    m.castShadow = opts.shadows;
    m.receiveShadow = opts.shadows;
    m.frustumCulled = false;
  }
  slotMesh.frustumCulled = false;
  // 판은 칸 판보다 낮게 깐다. 그리는 순서는 깊이로 정해지므로 scene에는 맨 뒤에 넣는다(앞 세 개의 순서는 그대로).
  const bands = new InstancedMesh(new PlaneGeometry(1, 1), white(COLORS.river), BAND_CAP);
  bands.name = 'bands';
  bands.rotation.x = -Math.PI / 2;
  bands.count = 0;
  bands.receiveShadow = opts.shadows;
  bands.frustumCulled = false;
  // 원판·테두리도 판처럼 맨 뒤에 넣는다(앞 네 개의 순서는 그대로).
  const flat = (name: string, color: number): InstancedMesh => {
    const m = new InstancedMesh(new CircleGeometry(1, DISC_SEGMENTS), white(color), PLATE_CAP);
    m.name = name;
    m.rotation.x = -Math.PI / 2;
    m.count = 0;
    m.receiveShadow = opts.shadows;
    m.frustumCulled = false;
    return m;
  };
  const plates = flat('plates', 0xffffff); // 색은 인스턴스마다(tone)
  const rims = flat('plateRims', COLORS.highlight);
  scene.add(slotMesh, rods, units, bands, plates, rims);

  const mtx = new Matrix4();
  const tint = new Color();

  return {
    setSlots(centers): void {
      const n = Math.min(centers.length, slotCap);
      for (let i = 0; i < n; i++) {
        const c = centers[i] as Vec2;
        // 평면을 눕혔으므로 로컬 (x, y)가 월드 (x, -z)가 된다: 로컬 y = -로직 y
        mtx.makeTranslation(c.x, -c.y, SLOT_Y);
        slotMesh.setMatrixAt(i, mtx);
      }
      slotMesh.count = n;
      slotMesh.instanceMatrix.needsUpdate = true;
    },
    setBands(rects): void {
      const n = Math.min(rects.length, BAND_CAP);
      for (let i = 0; i < n; i++) {
        const r = rects[i] as SceneRect;
        // 1×1 판을 사각형 크기로 늘려 가운데에 놓는다(로컬 y = -로직 y)
        mtx.makeScale(r.w, r.h, 1).setPosition(r.x + r.w / 2, -(r.y + r.h / 2), BAND_Y);
        bands.setMatrixAt(i, mtx);
      }
      bands.count = n;
      bands.instanceMatrix.needsUpdate = true;
    },
    setPlates(discs): void {
      const n = Math.min(discs.length, PLATE_CAP);
      let nr = 0;
      for (let i = 0; i < n; i++) {
        const d = discs[i] as PlateDisc;
        // 반지름 1인 원을 원판 크기로 늘린다(로컬 y = -로직 y)
        mtx.makeScale(d.radius, d.radius, 1).setPosition(d.center.x, -d.center.y, PLATE_Y);
        plates.setMatrixAt(i, mtx);
        plates.setColorAt(i, tint.set(PLATE_TONE[d.tone]));
        if (d.highlight === true) {
          const r = d.radius + RIM_WIDTH;
          mtx.makeScale(r, r, 1).setPosition(d.center.x, -d.center.y, RIM_Y);
          rims.setMatrixAt(nr++, mtx);
        }
      }
      plates.count = n;
      rims.count = nr;
      plates.instanceMatrix.needsUpdate = true;
      if (plates.instanceColor !== null) plates.instanceColor.needsUpdate = true;
      rims.instanceMatrix.needsUpdate = true;
    },
    setItems(items): void {
      let nu = 0;
      let nr = 0;
      for (const it of items) {
        const mesh = it.kind === 'rod' ? rods : units;
        const i = it.kind === 'rod' ? nr : nu;
        if (i >= (it.kind === 'rod' ? opts.rodCap : opts.unitCap)) continue;
        mtx.makeTranslation(it.x, BLOCK_CENTER_Y + (it.lift ?? 0), it.y);
        mesh.setMatrixAt(i, mtx);
        mesh.setColorAt(i, tint.set(colorOf(it)));
        if (it.kind === 'rod') nr++;
        else nu++;
      }
      units.count = nu;
      rods.count = nr;
      for (const m of [units, rods]) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor !== null) m.instanceColor.needsUpdate = true;
      }
    },
    dispose(): void {
      for (const m of [units, rods, slotMesh, bands, plates, rims]) {
        scene.remove(m);
        m.geometry.dispose();
        (m.material as MeshStandardMaterial).dispose();
        m.dispose();
      }
    },
  };
}
