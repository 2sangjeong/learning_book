// 활동 계약 (LLD L6). 모든 활동은 순수 reducer이며 화면·시간·난수에 의존하지 않는다.
import type { ActivityType, Answer, Problem } from '../problem.js';

export type Vec2 = { x: number; y: number }; // 로직 좌표, 블록 한 칸 = 1.0
export type Phase = 'manipulate' | 'ask' | 'helping' | 'feedback' | 'done';

export interface PieceView {
  id: string;
  kind: 'unit' | 'rod';
  slot: string | null;
  home: Vec2;
  fixed: boolean;
  /** 이 문제에서 아이가 옮겨서 더하는 낱개(처음부터 놓인 낱개·막대에는 없다). 뷰가 다른 색으로 그린다. */
  added?: true;
  /** 이 문제에서 덜어 낸 낱개(빼기 강 활동). 뷰가 옅은 색으로 그리고 그림에는 빗금을 친다. */
  takenAway?: true;
  /** 뛰어 세기에서 아이가 센 막대(M8.1). 뷰가 센 색으로 그리고 그 문제 동안 유지된다. */
  counted?: true;
  /** 처음 나타날 때 출발할 자리(풀린 막대의 낱개 10개). 없으면 home에서 나타난다. */
  from?: Vec2;
}
export interface SlotView {
  id: string;
  center: Vec2;
  zone: string;
}
/** 평평한 그림 위에 그릴 칸·글자(로직 좌표). 그림을 식으로(to-equation)가 쓴다. */
export interface SceneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface PictureScene {
  /** 둥근 칸. pieces: 이 칸에 든 조각 id의 앞부분(같이 세기에서 센 조각이 속한 칸을 강조한다). 빈 문자열이면 조각 없음. radius: 모서리 반지름(없으면 기본), 접시 그림이 크게 준다 */
  boxes: Array<SceneRect & { id: string; pieces: string; radius?: number }>;
  /** 가운데 정렬 글자(x, y는 글자 중심) */
  texts: Array<{ id: string; text: string; x: number; y: number; size: number }>;
  /** 칸·글자·아직 안 보이는 숫자 자리까지 담는 범위(단계가 바뀌어도 같다) */
  extent: SceneRect;
}

/** 접시(원판) 하나(4권): 칸 판 아래에 깔리는 원판. 강조 id 규약은 `plate:{i}`. */
export interface PlateView {
  id: string;
  center: Vec2;
  radius: number;
  /** open: 빈 접시·덜 찬 접시, done: 찬 접시(색만 바뀐다), reference: 몇의 몇 배의 기준 접시, counted: 뛰어 세기에서 센 접시 */
  tone: 'open' | 'done' | 'reference' | 'counted';
  /** 칸 표시를 그리는가(몇씩 몇 묶음은 칸을 그리지 않는다) */
  showSlots: boolean;
}

export interface BaseState<P extends Problem = Problem> {
  problem: P;
  phase: Phase;
  explain: boolean;
  helpUsed: boolean;
  result: null | { correct: true; clean: boolean };
  /** 한 문제에서 여러 번 묻는 활동(그림 → 식)이 지금 무엇을 묻는지. 카드 모양을 정한다. */
  askStage?: 'equation' | 'sum';
  effects: Effect[];
}

export type Action =
  | { t: 'drop'; pieceId: string; at: Vec2 }
  | { t: 'tap'; pieceId: string }
  | { t: 'submit' }
  | { t: 'answer'; value: Answer }
  | { t: 'helpDone' }
  | { t: 'effectsConsumed' }
  /** 아이가 한동안 가만히 있을 때 컨트롤러가 보낸다: cross-ten이 묶은 뒤 남은 낱개를 대신 빈 칸에 놓는다. 다른 상태·활동에서는 no-op. */
  | { t: 'autoPlace' };

export type Effect =
  | { t: 'say'; line: string; vars: Record<string, number> }
  | { t: 'snap'; pieceId: string; slot: string }
  | { t: 'return'; pieceId: string }
  | { t: 'bundle'; pieceIds: string[]; rodId: string }
  // 막대 하나가 낱개 10개로 풀린다(break-ten). 소리 없음. 낱개는 from(막대 자리)에서 칸으로 움직인다.
  | { t: 'unbundle'; rodId: string; pieceIds: string[] }
  // 같은 길이. 하나씩 강조하며 읽음. groupStarts: 새 묶음이 시작하는 낱말 번호(앞 묶음을 다 센 뒤 문장 쉼만큼 쉰다)
  | { t: 'countTogether'; spoken: string[]; highlight: string[]; groupStarts?: number[] }
  | { t: 'showEquation'; line: string; vars: Record<string, number> }
  // 조각들을 잠깐 함께 강조한다(소리 없음). cross-ten이 묶은 뒤 남은 낱개를 가리킨다.
  | { t: 'highlight'; ids: string[] };

/** 활동이 낼 수 있는 한 줄: say·showEquation의 (line, vars). 목소리 문장 목록(voice.ts)이 쓴다. */
export interface LineVarsEntry {
  line: string;
  vars: Record<string, number>;
}

export interface ActivityDef<S extends BaseState = BaseState> {
  type: ActivityType;
  supportsTap: boolean;
  init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): S;
  /** 순수 함수. phase에 맞지 않거나 없는 pieceId면 같은 state 객체를 돌려준다. */
  reduce(state: S, action: Action): S;
  pieces(state: S): PieceView[];
  slots(state: S): SlotView[];
  /** 접시를 쓰는 활동(4권)이 원판을 그릴 때 쓴다(없으면 원판 없음). */
  plates?(state: S): PlateView[];
  /** "다 했어요" 버튼(submit)으로 판정하는 활동이면 true. 문제 종류가 아니라 활동이 정한다. */
  submits?: boolean;
  /** submit이 기록할 답. 없으면 매트에 놓은 막대·낱개 수({built}). */
  submittedAnswer?(state: S): Answer;
  /** 평평한 그림 뷰가 칸·기호·숫자를 그릴 때 쓴다(없으면 조각만 그린다). */
  scene?(state: S): PictureScene | null;
  /**
   * 그 문제에서 활동이 낼 수 있는 모든 say·showEquation의 (line, vars). countTick처럼 k가 들어가는 줄은 가능한 k 전부.
   * reduce가 쓰는 varsOf에서 만든다(따로 계산하지 않는다). 문제 종류가 맞지 않으면 init처럼 던진다.
   */
  lineVars(problem: Problem, opts: { explain: boolean }): LineVarsEntry[];
}
