// 그림을 식으로(math.b2.s4): [앞 수 칸] + [뒤 수 칸] = [ ? ] 한 줄 배치 계산(로직 좌표, 블록 한 칸 = 1.0).
// 칸 안에서는 막대 다음에 낱개를 바짝 붙이고(ROD_UNIT_GAP), 칸 사이는 +·= 기호가 들어갈 만큼 넓게 띄운다(BOX_GAP).
import { ROD_HALF, ROD_LENGTH, UNIT_RADIUS } from './geometry.js';
import type { PictureScene, SceneRect, Vec2 } from './contract.js';

export const ROD_PITCH = 1.5;
export const UNIT_PITCH = 1;
export const UNIT_COLS = 5;
/** 같은 칸 안에서 막대와 낱개 사이 간격(칸 사이 간격의 절반보다 작아야 한 묶음으로 읽힌다) */
export const ROD_UNIT_GAP = 0.6;
/** 칸과 칸 사이 간격(가운데에 +·=) */
export const BOX_GAP = 3.2;
const PAD = 0.8;
const MIN_BOX_W = 3.2;
export const SUM_BOX_W = 4.8; // 두 자리 합(글자 폭 약 3.2)이 테두리 안에 들어간다
const MAT_Y = 4.5; // 막대(길이 10)가 y -0.5..9.5에 놓이는 가운데 줄
const LABEL_GAP = 1.7;
const LABEL_SIZE = 2.2;
const SIGN_SIZE = 3;
export const ANSWER_SIZE = 2.7;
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

// ── 그림을 식으로 빼기(math.b3.s4): [그림 칸 하나] = [ ? ]. 그림은 a개를 그대로 그리고, 덜어 낼 b개에 빗금을 친다. ──
/** 칸 아래 "a − b"(약 6.5)가 칸보다 넓어지지 않게 하는 최소 칸 너비 */
const MIN_SUB_BOX_W = 8;
const SUB_GAP = 3.2; // 그림 칸과 = 사이는 덧셈과 같은 칸 사이 간격

export interface SubtractionLayout {
  /** a개를 담은 그림 칸 */
  box: SceneRect;
  /** 차가 들어갈 ? 칸 */
  sum: SceneRect;
  /** 막대(받아내림이면 하나가 풀려 한 개 적다) */
  rods: Vec2[];
  /** 풀린 막대의 낱개 10개(5열 2줄, 받아내림이 없으면 비어 있다) */
  ten: Vec2[];
  /** 낱개(a % 10개) */
  ones: Vec2[];
  /** 빗금 칠 개수: 풀린 10의 끝 ten개, 낱개의 끝 ones개. 받아내림이면 낱개 전부 + 풀린 10의 끝 (b − a % 10)개 */
  struck: { ten: number; ones: number };
  equals: Vec2;
  /** 칸 아래 "a − b" 줄의 가운데 y */
  labelY: number;
  extent: SceneRect;
}

export function layoutSubtraction(a: number, b: number): SubtractionLayout {
  const ones = a % 10;
  const borrow = ones < b; // borrows(a, b)와 같다
  const rodCount = Math.floor(a / 10) - (borrow ? 1 : 0);
  const tenCount = borrow ? 10 : 0;
  const top = MAT_Y - ROD_LENGTH / 2 - PAD;
  const h = ROD_LENGTH + PAD * 2;

  const widths = [rodsWidth(rodCount), unitsWidth(tenCount), unitsWidth(ones)].filter((w) => w > 0);
  const content = widths.reduce((s, w) => s + w, 0) + Math.max(0, widths.length - 1) * ROD_UNIT_GAP;
  const box: SceneRect = { x: 0, y: top, w: Math.max(MIN_SUB_BOX_W, content + PAD * 2), h };
  const sum: SceneRect = { x: box.x + box.w + SUB_GAP, y: top, w: SUM_BOX_W, h };

  let cursor = box.x + (box.w - content) / 2;
  const rods = Array.from({ length: rodCount }, (_, i) => ({ x: cursor + ROD_HALF + i * ROD_PITCH, y: MAT_Y }));
  if (rodCount > 0) cursor += rodsWidth(rodCount) + ROD_UNIT_GAP;
  const ten = unitsAt(cursor + UNIT_RADIUS, tenCount);
  if (tenCount > 0) cursor += unitsWidth(tenCount) + ROD_UNIT_GAP;
  const onesAt = unitsAt(cursor + UNIT_RADIUS, ones);

  const labelY = top + h + LABEL_GAP;
  const bottom = labelY + LABEL_SIZE / 2 + BOTTOM_PAD;
  return {
    box,
    sum,
    rods,
    ten,
    ones: onesAt,
    struck: borrow ? { ten: b - ones, ones } : { ten: 0, ones: b },
    equals: { x: box.x + box.w + SUB_GAP / 2, y: top + h / 2 },
    labelY,
    extent: { x: box.x, y: top, w: sum.x + sum.w - box.x, h: bottom - top },
  };
}

/** 단계별로 보이는 것: numbers = 칸 아래 "a − b"(식 카드를 맞힌 뒤), sum = ? 자리의 차(차를 맞힌 뒤). 빼기 기호는 U+2212다. */
export function subtractionScene(a: number, b: number, shown: { numbers: boolean; sum: boolean }): PictureScene {
  const l = layoutSubtraction(a, b);
  const center = (r: SceneRect): number => r.x + r.w / 2;
  const texts: PictureScene['texts'] = [
    { id: 'equals', text: '=', x: l.equals.x, y: l.equals.y, size: SIGN_SIZE },
    { id: 'answer', text: shown.sum ? String(a - b) : '?', x: center(l.sum), y: l.equals.y, size: ANSWER_SIZE },
  ];
  if (shown.numbers) texts.push({ id: 'label', text: `${a} \u2212 ${b}`, x: center(l.box), y: l.labelY, size: LABEL_SIZE });
  return {
    boxes: [
      { id: 'a', pieces: 'a', ...l.box },
      { id: 'sum', pieces: '', ...l.sum },
    ],
    texts,
    extent: l.extent,
  };
}

// ── 그림을 식으로 곱하기(math.b4.s5): [접시 m개] = [ ? ]. 접시마다 점 k개(최대 3열), 접시 사이는 점 간격의 2배 이상 띄워 묶음으로 읽힌다. ──
const PLATE_COLS = 3;
const PLATE_PAD = 1.2;
/** 점 줄이 둘(k = 4·5)이어도 들어가는 접시 높이 */
const PLATE_H = (2 - 1) * UNIT_PITCH + UNIT_RADIUS * 2 + PLATE_PAD * 2;
const PLATE_GAP = 2.4; // 접시 사이(점 간격 1.0의 2배 이상)
const TIMES_GAP = 3.2; // 마지막 접시와 = 사이는 덧셈과 같은 칸 사이 간격

export interface TimesLayout {
  /** 접시 칸 m개(왼쪽에서 오른쪽) */
  boxes: SceneRect[];
  /** 접시마다 점 k개의 가운데(칸 안, 3열 격자) */
  dots: Vec2[][];
  /** 곱이 들어갈 ? 칸 */
  sum: SceneRect;
  equals: Vec2;
  /** 칸 아래 "k × m" 줄의 가운데 y */
  labelY: number;
  extent: SceneRect;
}

export function layoutTimes(k: number, m: number): TimesLayout {
  const cols = Math.min(k, PLATE_COLS);
  const rows = Math.ceil(k / PLATE_COLS);
  const plateW = (cols - 1) * UNIT_PITCH + UNIT_RADIUS * 2 + PLATE_PAD * 2;
  const top = MAT_Y - PLATE_H / 2;
  const boxes: SceneRect[] = Array.from({ length: m }, (_, i) => ({ x: i * (plateW + PLATE_GAP), y: top, w: plateW, h: PLATE_H }));
  const dots = boxes.map((b) =>
    Array.from({ length: k }, (_, j) => ({
      x: b.x + b.w / 2 + ((j % PLATE_COLS) - (cols - 1) / 2) * UNIT_PITCH,
      y: MAT_Y + (Math.floor(j / PLATE_COLS) - (rows - 1) / 2) * UNIT_PITCH,
    })),
  );
  const lastRight = (boxes[m - 1] as SceneRect).x + plateW;
  const sum: SceneRect = { x: lastRight + TIMES_GAP, y: top, w: SUM_BOX_W, h: PLATE_H };
  const labelY = top + PLATE_H + LABEL_GAP;
  const bottom = labelY + LABEL_SIZE / 2 + BOTTOM_PAD;
  return {
    boxes,
    dots,
    sum,
    equals: { x: lastRight + TIMES_GAP / 2, y: top + PLATE_H / 2 },
    labelY,
    extent: { x: 0, y: top, w: sum.x + sum.w, h: bottom - top },
  };
}

/** 단계별로 보이는 것: numbers = 칸 아래 "k × m"(식 카드를 맞힌 뒤), sum = ? 자리의 곱(곱을 맞힌 뒤). 곱하기 기호는 U+00D7이다. */
export function timesScene(k: number, m: number, shown: { numbers: boolean; sum: boolean }): PictureScene {
  const l = layoutTimes(k, m);
  const center = (r: SceneRect): number => r.x + r.w / 2;
  const texts: PictureScene['texts'] = [
    { id: 'equals', text: '=', x: l.equals.x, y: l.equals.y, size: SIGN_SIZE },
    { id: 'answer', text: shown.sum ? String(k * m) : '?', x: center(l.sum), y: l.equals.y, size: ANSWER_SIZE },
  ];
  if (shown.numbers) {
    const first = l.boxes[0] as SceneRect;
    const last = l.boxes[m - 1] as SceneRect;
    texts.push({ id: 'label', text: `${k} \u00d7 ${m}`, x: (first.x + last.x + last.w) / 2, y: l.labelY, size: LABEL_SIZE });
  }
  return {
    boxes: [
      ...l.boxes.map((b, i) => ({ id: `p${i}`, pieces: `p${i}u`, radius: Math.min(b.w, b.h) / 2, ...b })),
      { id: 'sum', pieces: '', ...l.sum },
    ],
    texts,
    extent: l.extent,
  };
}
