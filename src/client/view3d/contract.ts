// L10 타입만(T10이 구현한다). 이 태스크의 시험은 가짜 view를 쓴다.
import type * as THREE from 'three';
import type { Action, Effect, PieceView, SlotView, Vec2 } from '../../logic/activities/contract.js';

export interface Stage {
  toLogic(clientX: number, clientY: number): Vec2;
  onFrame(cb: (dtMs: number) => void): () => void;
  fps(): number;
  dispose(): void;
  readonly scene: THREE.Scene;
}

export interface ActivityView {
  mount(stage: Stage): void;
  render(pieces: PieceView[], slots: SlotView[]): void;
  play(effect: Effect): Promise<void>;
  onIntent(cb: (a: Action) => void): void;
  unmount(): void;
}
