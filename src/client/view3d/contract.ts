// L10 타입. 구현은 stage.ts(Stage)와 views/*(ActivityView).
import type * as THREE from 'three';
import type { Action, Effect, PictureScene, PieceView, PlateView, SlotView, Vec2 } from '../../logic/activities/contract.js';

/** 화면에 꽉 차게 보여 줄 로직 좌표 범위(블록 한 칸 = 1.0) */
export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** 같이 세기에서 블록 하나를 강조해 두는 기본 간격(ms). 목소리가 없으면 이 박자로 센다. */
export const HIGHLIGHT_MS = 450;
/** highlight 효과(남은 낱개 안내)가 조각들을 함께 강조해 두는 시간(ms). */
export const FLASH_MS = 1400;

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
  /** 매 프레임 그리기 전에 불린다. 아직 움직이는 중이면 true를 돌려준다(그동안 계속 그린다). */
  onFrame(cb: (dtMs: number) => boolean | void): () => void;
  /** 그릴 것이 바뀌었다고 알린다(필요할 때만 그리므로, 장면을 바꾼 쪽이 부른다). */
  invalidate(): void;
  fps(): number;
  dispose(): void;
}

export interface ActivityView {
  mount(stage: Stage): void;
  /** 새 문제가 시작됨을 알린다(조각 id가 같아도 모두 새로 그린다). 그 뒤 render가 이어진다. */
  reset(problemKey: string): void;
  /**
   * scene: 평평한 그림 뷰가 칸·기호·숫자를 그릴 때 쓴다(없으면 조각만).
   * plates: 접시 활동(4권)의 원판. 있으면 원판과 칸을 render마다 다시 그린다(카메라는 새 문제의 첫 render에만 맞춘다). 없으면 원판 없음.
   */
  render(pieces: PieceView[], slots: SlotView[], scene?: PictureScene | null, plates?: PlateView[]): void;
  /** countTogether는 i번째 강조 뒤 pace(i)를 기다린다(없으면 HIGHLIGHT_MS). 다른 효과는 pace를 쓰지 않는다. */
  play(effect: Effect, pace?: (i: number) => Promise<void>): Promise<void>;
  onIntent(cb: (a: Action) => void): void;
  /** 아이가 화면을 누른 것(끌기 시작 포함)을 알린다. 가만히 있는 시간을 재는 컨트롤러가 쓴다. */
  onTouch?(cb: () => void): void;
  unmount(): void;
  /** 확인용: 조각이 지금 화면에 그려진 로직 위치(움직이는 중이면 그 순간 값). 보이지 않거나 없으면 null. */
  piecePos?(id: string): Vec2 | null;
}
