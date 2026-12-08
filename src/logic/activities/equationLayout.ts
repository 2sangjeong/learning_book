// 그림을 식으로(math.b2.s4): [앞 수 칸] + [뒤 수 칸] = [ ? ] 한 줄 배치 계산(로직 좌표, 블록 한 칸 = 1.0).
// 칸 안에서는 막대 다음에 낱개를 바짝 붙이고(ROD_UNIT_GAP), 칸 사이는 +·= 기호가 들어갈 만큼 넓게 띄운다(BOX_GAP).
import type { PictureScene, SceneRect, Vec2 } from './contract.js';

export const ROD_HALF = 0.45;
export const ROD_PITCH = 1.5;
export const UNIT_RADIUS = 0.4;
export const UNIT_PITCH = 1;
export const UNIT_COLS = 5;
/** 같은 칸 안에서 막대와 낱개 사이 간격(칸 사이 간격의 절반보다 작아야 한 묶음으로 읽힌다) */
export const ROD_UNIT_GAP = 0.6;
/** 칸과 칸 사이 간격(가운데에 +·=) */
export const BOX_GAP = 3.2;
const PAD = 0.8;
const MIN_BOX_W = 3.2;
const SUM_BOX_W = 4.8; // 두 자리 합(글자 폭 약 3.2)이 테두리 안에 들어간다
const MAT_Y = 4.5; // 막대(길이 10)가 y -0.5..9.5에 놓이는 가운데 줄
const ROD_LENGTH = 10;
const LABEL_GAP = 1.7;
const LABEL_SIZE = 2.2;
const SIGN_SIZE = 3;
const ANSWER_SIZE = 2.7;
const BOTTOM_PAD = 1.3;

export interface EquationLayout {
  boxes: { a: SceneRect; b: SceneRect; sum: SceneRect };
  rods: Vec2[];
  leftUnits: Vec2[];
  rightUnits: Vec2[];
  plus: Vec2;
  equals: Vec2;
  /** +·=의 글자 크기(낱개 지름 이상) */
  symbolSize: number;
  /** 칸 아래 숫자 줄의 가운데 y */
  labelY: number;
  /** 칸·기호·숫자 자리를 모두 담는 범위(단계가 바뀌어도 같다) */
  extent: SceneRect;
}

const rodsWidth = (rods: number): number => (rods === 0 ? 0 : ROD_HALF * 2 + (rods - 1) * ROD_PITCH);
const unitsWidth = (n: number): number => (n === 0 ? 0 : (Math.min(n, UNIT_COLS) - 1) * UNIT_PITCH + UNIT_RADIUS * 2);

/** 낱개를 5열 격자로, 줄 수만큼 칸 가운데 높이에 모아 놓는다. x0는 첫 낱개의 중심 x. */
function unitsAt(x0: number, n: number): Vec2[] {
  const rows = Math.ceil(n / UNIT_COLS);
  return Array.from({ length: n }, (_, i) => ({ x: x0 + (i % UNIT_COLS) * UNIT_PITCH, y: MAT_Y - (rows - 1) / 2 + Math.floor(i / UNIT_COLS) }));
}

export function layoutEquation(a: number, b: number): EquationLayout {
  const rodCount = Math.floor(a / 10);
  const leftOnes = a % 10;
  const top = MAT_Y - ROD_LENGTH / 2 - PAD;
  const h = ROD_LENGTH + PAD * 2;

  const leftContent = rodsWidth(rodCount) + (rodCount > 0 && leftOnes > 0 ? ROD_UNIT_GAP : 0) + unitsWidth(leftOnes);
  const boxA: SceneRect = { x: 0, y: top, w: Math.max(MIN_BOX_W, leftContent + PAD * 2), h };
  const rightContent = unitsWidth(b);
  const boxB: SceneRect = { x: boxA.x + boxA.w + BOX_GAP, y: top, w: Math.max(MIN_BOX_W, rightContent + PAD * 2), h };
  const boxSum: SceneRect = { x: boxB.x + boxB.w + BOX_GAP, y: top, w: SUM_BOX_W, h };

  const left0 = boxA.x + (boxA.w - leftContent) / 2;
  const rods = Array.from({ length: rodCount }, (_, i) => ({ x: left0 + ROD_HALF + i * ROD_PITCH, y: MAT_Y }));
  const leftUnitX0 = left0 + rodsWidth(rodCount) + (rodCount > 0 ? ROD_UNIT_GAP : 0) + UNIT_RADIUS;
  const right0 = boxB.x + (boxB.w - rightContent) / 2 + UNIT_RADIUS;

  const midY = top + h / 2;
  const labelY = top + h + LABEL_GAP;
  const bottom = labelY + LABEL_SIZE / 2 + BOTTOM_PAD;
  return {
    boxes: { a: boxA, b: boxB, sum: boxSum },
    rods,
    leftUnits: unitsAt(leftUnitX0, leftOnes),
    rightUnits: unitsAt(right0, b),
    plus: { x: boxA.x + boxA.w + BOX_GAP / 2, y: midY },
    equals: { x: boxB.x + boxB.w + BOX_GAP / 2, y: midY },
    symbolSize: SIGN_SIZE,
    labelY,
    extent: { x: boxA.x, y: top, w: boxSum.x + boxSum.w - boxA.x, h: bottom - top },
  };
}

/** 단계별로 보이는 것: numbers = 칸 아래 앞 수·뒤 수(식 카드를 맞힌 뒤), sum = ? 자리의 합(합을 맞힌 뒤). */
export function equationScene(a: number, b: number, shown: { numbers: boolean; sum: boolean }): PictureScene {
  const l = layoutEquation(a, b);
  const center = (r: SceneRect): number => r.x + r.w / 2;
  const texts: PictureScene['texts'] = [
    { id: 'plus', text: '+', x: l.plus.x, y: l.plus.y, size: l.symbolSize },
    { id: 'equals', text: '=', x: l.equals.x, y: l.equals.y, size: l.symbolSize },
    { id: 'answer', text: shown.sum ? String(a + b) : '?', x: center(l.boxes.sum), y: l.plus.y, size: ANSWER_SIZE },
  ];
  if (shown.numbers) {
    texts.push({ id: 'a', text: String(a), x: center(l.boxes.a), y: l.labelY, size: LABEL_SIZE }, { id: 'b', text: String(b), x: center(l.boxes.b), y: l.labelY, size: LABEL_SIZE });
  }
  return {
    boxes: [
      { id: 'a', pieces: 'a', ...l.boxes.a },
      { id: 'b', pieces: 'b', ...l.boxes.b },
      { id: 'sum', pieces: '', ...l.boxes.sum },
    ],
    texts,
    extent: l.extent,
  };
}
