import {
  BoxGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  type Scene,
} from 'three';
import type { Vec2 } from '../../logic/activities/contract.js';

/** L10 치수·색 */
export const UNIT_SIZE = 0.9;
export const PITCH = 1.0;
/** 막대 = 낱개 10개 길이(칸 간격 포함해 10칸에서 틈 하나를 뺀 길이) */
export const ROD_LENGTH = 10 * PITCH - (PITCH - UNIT_SIZE);
export const BLOCK_CENTER_Y = UNIT_SIZE / 2;
export const COLORS = { unit: 0xe9b949, rod: 0xc98e1e, slot: 0xd9d4c7, bg: 0xf6f3ec, highlight: 0xf6dc8a } as const;

export interface BlockItem {
  kind: 'unit' | 'rod';
  /** 로직 좌표 중심. 막대는 로직 y 방향으로 길다. */
  x: number;
  y: number;
  /** 바닥에서 띄운 높이 */
  lift?: number;
  highlight?: boolean;
}

export interface Blocks {
  setSlots(centers: Vec2[]): void;
  /** 이번 프레임에 그릴 블록 전부. 용량을 넘는 것은 그리지 않는다. */
  setItems(items: BlockItem[]): void;
  dispose(): void;
}

export interface BlocksOptions {
  unitCap: number;
  rodCap: number;
  shadows: boolean;
}

/** 낱개 InstancedMesh 1개, 막대 InstancedMesh 1개, 칸 InstancedMesh 1개. 로직 (x, y)는 월드 (x, z). */
export function createBlocks(scene: Scene, opts: BlocksOptions): Blocks {
  const white = (color: number): MeshStandardMaterial => new MeshStandardMaterial({ color });
  const units = new InstancedMesh(new BoxGeometry(UNIT_SIZE, UNIT_SIZE, UNIT_SIZE), white(0xffffff), opts.unitCap);
  const rods = new InstancedMesh(new BoxGeometry(UNIT_SIZE, UNIT_SIZE, ROD_LENGTH), white(0xffffff), opts.rodCap);
  const slotCap = 32;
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
  scene.add(slotMesh, rods, units);

  const mtx = new Matrix4();
  const tint = new Color();
  const base = { unit: new Color(COLORS.unit), rod: new Color(COLORS.rod), highlight: new Color(COLORS.highlight) };

  return {
    setSlots(centers): void {
      const n = Math.min(centers.length, slotCap);
      for (let i = 0; i < n; i++) {
        const c = centers[i] as Vec2;
        // 평면을 눕혔으므로 로컬 (x, y)가 월드 (x, -z)가 된다: 로컬 y = -로직 y
        mtx.makeTranslation(c.x, -c.y, 0.01);
        slotMesh.setMatrixAt(i, mtx);
      }
      slotMesh.count = n;
      slotMesh.instanceMatrix.needsUpdate = true;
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
        mesh.setColorAt(i, tint.copy(it.highlight === true ? base.highlight : base[it.kind]));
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
      for (const m of [units, rods, slotMesh]) {
        scene.remove(m);
        m.geometry.dispose();
        (m.material as MeshStandardMaterial).dispose();
        m.dispose();
      }
    },
  };
}
