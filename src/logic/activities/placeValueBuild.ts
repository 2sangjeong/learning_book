// place-value-build (math.b1.s4): 막대와 낱개로 목표 수를 만들거나(build), 그림의 수를 읽는다(picture).
import type { Answer, Problem } from '../problem.js';
import type { Action, ActivityDef, BaseState, Effect, LineVarsEntry, PieceView, SlotView, Vec2 } from './contract.js';
import { consumeEffects, countRodsThenUnits, judge, linesOf, placeOnSlots, resumeAsk } from './flow.js';
import { snapTarget } from './snap.js';

type PlaceProblem = Extract<Problem, { kind: 'build' | 'picture' }>;
export interface PlaceValueState extends BaseState<PlaceProblem> {
  pieces: PieceView[];
  serial: number; // 조각 id 발급용(공급대에서 새 조각이 나올 때마다 올린다)
}

export const MIN_N = 10;
export const MAX_N = 30;
const ROD_SLOTS = 3;
const UNIT_SLOTS = 19;
/** 매트에 놓을 수 있는 최대 수(막대 칸 3 × 10 + 낱개 칸 19). 넘치게 만든 매트를 센 도움은 이 수까지 센다. */
export const MAT_CAPACITY = ROD_SLOTS * 10 + UNIT_SLOTS;
const UNIT_COLS = 5;
const MAT_Y = 4.5; // 막대(길이 10)가 y -0.5..9.5에 놓이는 가운데 줄
const ROD_PITCH = 1.5;
const UNIT_X0 = 5.5;
const UNIT_Y0 = 3; // 낱개 칸 4줄(y 3..6)은 막대 줄 가운데에 맞춘다
const ROD_SUPPLY: Vec2 = { x: -2, y: MAT_Y };
const UNIT_SUPPLY: Vec2 = { x: 12, y: MAT_Y };

const rodCenter = (i: number): Vec2 => ({ x: i * ROD_PITCH, y: MAT_Y });
const unitCenter = (i: number): Vec2 => ({ x: UNIT_X0 + (i % UNIT_COLS), y: UNIT_Y0 + Math.floor(i / UNIT_COLS) });

const SLOTS: SlotView[] = [
  ...Array.from({ length: ROD_SLOTS }, (_, i) => ({ id: `rs${i}`, center: rodCenter(i), zone: 'rod' })),
  ...Array.from({ length: UNIT_SLOTS }, (_, i) => ({ id: `us${i}`, center: unitCenter(i), zone: 'unit' })),
];
const SLOT_INDEX = new Map(SLOTS.map((s, i) => [s.id, i]));
const ZONE_SLOTS = { rod: SLOTS.filter((s) => s.zone === 'rod'), unit: SLOTS.filter((s) => s.zone === 'unit') };

/** 뷰가 화면 범위를 잡을 때 쓴다. */
export const layout = { rodCenter, unitCenter, rodSupply: ROD_SUPPLY, unitSupply: UNIT_SUPPLY } as const;

const varsOf = (p: PlaceProblem): Record<string, number> => ({ n: p.n, tens: Math.floor(p.n / 10), ones: p.n % 10 });
const slotOrder = (p: PieceView): number => SLOT_INDEX.get(p.slot ?? '') ?? -1;
const onMat = (pieces: PieceView[]): PieceView[] => pieces.filter((p) => p.slot !== null).sort((a, b) => slotOrder(a) - slotOrder(b));

function supplyPiece(kind: 'rod' | 'unit', serial: number): PieceView {
  return { id: `${kind === 'rod' ? 'r' : 'u'}${serial}`, kind, slot: null, home: { ...(kind === 'rod' ? ROD_SUPPLY : UNIT_SUPPLY) }, fixed: false };
}

/** 그림(picture) 조각: 막대는 막대 칸 자리에, 낱개는 낱개 칸 자리에 그려진다. */
function pictureOf(n: number): PieceView[] {
  const rods = Array.from({ length: Math.floor(n / 10) }, (_, i) => ({ id: `pr${i}`, kind: 'rod' as const, slot: null, home: rodCenter(i), fixed: true }));
  const ones = Array.from({ length: n % 10 }, (_, i) => ({ id: `pu${i}`, kind: 'unit' as const, slot: null, home: unitCenter(i), fixed: true }));
  return [...rods, ...ones];
}

function init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): PlaceValueState {
  if (problem.kind !== 'build' && problem.kind !== 'picture') throw new Error(`place-value-build: build·picture 문제가 아니다: ${problem.kind}`);
  if (!Number.isInteger(problem.n) || problem.n < MIN_N || problem.n > MAX_N) {
    throw new Error(`place-value-build: n은 ${MIN_N}..${MAX_N}여야 한다: ${problem.n}`);
  }
  const isBuild = problem.kind === 'build';
  return {
    problem,
    phase: isBuild ? 'manipulate' : 'ask',
    explain: opts.explain ?? false,
    helpUsed: false,
    result: null,
    effects: [{ t: 'say', line: isBuild ? 'introBuild' : 'introPicture', vars: varsOf(problem) }],
    pieces: isBuild ? [supplyPiece('rod', 0), supplyPiece('unit', 1)] : pictureOf(problem.n),
    serial: 2,
  };
}

/** 공급대 조각을 칸에 놓으면 공급대에 같은 종류의 새 조각이 생긴다(무한). 놓은 조각을 매트 밖에 놓으면 공급대로 돌아간다(조각 제거). */
function drop(state: PlaceValueState, pieceId: string, at: Vec2): PlaceValueState {
  const piece = state.pieces.find((p) => p.id === pieceId);
  if (state.problem.kind !== 'build' || state.phase !== 'manipulate' || piece === undefined || piece.fixed) return state;

  const zone = ZONE_SLOTS[piece.kind];
  const placed = placeOnSlots(state.pieces, zone, pieceId, at);
  if (placed.effect.t === 'return') {
    const nearSlot = snapTarget(at, zone, new Set(), 1.0) !== null; // 칸 위에 놓았지만 모두 찼다면 제 자리로
    const back = piece.slot === null || nearSlot ? state.pieces : state.pieces.filter((p) => p.id !== pieceId);
    return { ...state, pieces: back, effects: [...state.effects, placed.effect] };
  }
  const fromSupply = piece.slot === null;
  return {
    ...state,
    pieces: fromSupply ? [...placed.pieces, supplyPiece(piece.kind, state.serial)] : placed.pieces,
    serial: fromSupply ? state.serial + 1 : state.serial,
    effects: [...state.effects, placed.effect],
  };
}

/** 낱개 10개를 막대 하나로 바꾼다: 앞 칸의 낱개 10개를 빼고 빈 막대 칸에 막대를 놓고, 남은 낱개는 앞 칸부터 채운다. */
function bundleOnes(state: PlaceValueState): PlaceValueState {
  const ones = onMat(state.pieces).filter((p) => p.kind === 'unit');
  const bundled = ones.slice(0, 10);
  const taken = new Set(state.pieces.filter((p) => p.kind === 'rod' && p.slot !== null).map((p) => p.slot));
  const free = ZONE_SLOTS.rod.find((s) => !taken.has(s.id));
  if (free === undefined) return state; // 합이 같은데 막대 칸이 없을 수는 없다(n ≤ 30)
  const ids = new Set(bundled.map((p) => p.id));
  const rodId = `r${state.serial}`;
  const rod: PieceView = { id: rodId, kind: 'rod', slot: free.id, home: { ...ROD_SUPPLY }, fixed: true };
  const rest = ones.slice(10).map((p, i) => [p.id, ZONE_SLOTS.unit[i]?.id ?? null] as const);
  const repacked = state.pieces
    .filter((p) => !ids.has(p.id))
    .map((p) => {
      const to = rest.find(([id]) => id === p.id);
      return to === undefined ? p : { ...p, slot: to[1] };
    });
  return {
    ...state,
    pieces: [...repacked, rod],
    serial: state.serial + 1,
    effects: [
      ...state.effects,
      { t: 'say', line: 'tooManyOnes', vars: varsOf(state.problem) },
      { t: 'bundle', pieceIds: bundled.map((p) => p.id), rodId },
    ],
  };
}

function submit(state: PlaceValueState): PlaceValueState {
  if (state.problem.kind !== 'build' || state.phase !== 'manipulate') return state;
  const mat = onMat(state.pieces);
  const rods = mat.filter((p) => p.kind === 'rod').length;
  const ones = mat.length - rods;
  if (rods * 10 + ones === state.problem.n && ones >= 10) return bundleOnes(state); // 합은 맞다: 틀림이 아니다
  const vars = varsOf(state.problem);
  // judge는 ask에서만 판정한다: 만들기는 "다 했어요"를 누른 순간이 곧 묻는 순간이다.
  return judge({ ...state, phase: 'ask' }, { built: { rods, ones } }, { right: [], help: [{ t: 'say', line: 'help', vars }, countRodsThenUnits(mat)] });
}

function answer(state: PlaceValueState, value: Answer): PlaceValueState {
  if (state.problem.kind !== 'picture') return state;
  const vars = varsOf(state.problem);
  return judge(state, value, { right: [], help: [{ t: 'say', line: 'help', vars }, countRodsThenUnits(state.pieces)] });
}

function helpDone(state: PlaceValueState): PlaceValueState {
  const vars = varsOf(state.problem);
  if (state.problem.kind === 'picture') return resumeAsk(state, { t: 'say', line: 'ask', vars });
  if (state.phase !== 'helping') return state;
  return { ...state, phase: 'manipulate', effects: [...state.effects, { t: 'say', line: 'introBuild', vars }] as Effect[] };
}

function reduce(state: PlaceValueState, action: Action): PlaceValueState {
  switch (action.t) {
    case 'drop':
      return drop(state, action.pieceId, action.at);
    case 'submit':
      return submit(state);
    case 'answer':
      return answer(state, action.value);
    case 'helpDone':
      return helpDone(state);
    case 'effectsConsumed':
      return consumeEffects(state);
    default: // tap: 이 활동은 쓰지 않는다
      return state;
  }
}

/** explain 여부와 상관없다: 만들기는 다 했어요(submit)가, 그림 읽기는 처음부터 ask가 묻는 순간이다. */
function lineVars(problem: Problem): LineVarsEntry[] {
  if (problem.kind !== 'build' && problem.kind !== 'picture') throw new Error(`place-value-build: build·picture 문제가 아니다: ${problem.kind}`);
  const vars = varsOf(problem);
  return problem.kind === 'build' ? linesOf(vars, 'introBuild', 'tooManyOnes', 'help') : linesOf(vars, 'introPicture', 'ask', 'help');
}

export const placeValueBuild: ActivityDef<PlaceValueState> = {
  type: 'place-value-build',
  supportsTap: false,
  submits: true,
  init,
  reduce,
  lineVars,
  pieces: (s) => s.pieces,
  slots: (s) => (s.problem.kind === 'build' ? SLOTS : []),
};
