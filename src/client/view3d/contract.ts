// L10 타입. 구현은 stage.ts(Stage)와 views/*(ActivityView).
import type * as THREE from 'three';
import type { Action, Effect, PieceView, SlotView, Vec2 } from '../../logic/activities/contract.js';

/** 화면에 꽉 차게 보여 줄 로직 좌표 범위(블록 한 칸 = 1.0) */
export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly scene: THREE.Scene;
  /** 화면(client px) → 로직 좌표. 블록 중심 높이의 바닥 면과 만나는 점. */
  toLogic(clientX: number, clientY: number): Vec2;
  /** 로직 좌표 → 화면(client px) */
  toClient(x: number, y: number): [number, number];
  /** 로직 한 칸이 화면에서 차지하는 길이(CSS px) */
  cellPx(): number;
  /** 고정 카메라를 이 범위가 화면에 가장 크게 들어오도록 맞춘다(창 크기가 바뀌면 다시 맞춘다). */
  fit(bounds: Bounds): void;
  onFrame(cb: (dtMs: number) => void): () => void;
  fps(): number;
  dispose(): void;
}

export interface ActivityView {
  mount(stage: Stage): void;
  render(pieces: PieceView[], slots: SlotView[]): void;
  play(effect: Effect): Promise<void>;
  onIntent(cb: (a: Action) => void): void;
  unmount(): void;
  /** 확인용: 조각이 지금 화면에 그려진 로직 위치(움직이는 중이면 그 순간 값). 보이지 않거나 없으면 null. */
  piecePos?(id: string): Vec2 | null;
}
