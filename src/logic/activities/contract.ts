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
}
export interface SlotView {
  id: string;
  center: Vec2;
  zone: string;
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
  | { t: 'effectsConsumed' };

export type Effect =
  | { t: 'say'; line: string; vars: Record<string, number> }
  | { t: 'snap'; pieceId: string; slot: string }
  | { t: 'return'; pieceId: string }
  | { t: 'bundle'; pieceIds: string[]; rodId: string }
  | { t: 'countTogether'; spoken: string[]; highlight: string[] } // 같은 길이. 하나씩 강조하며 읽음
  | { t: 'showEquation'; line: string; vars: Record<string, number> };

export interface ActivityDef<S extends BaseState = BaseState> {
  type: ActivityType;
  supportsTap: boolean;
  init(problem: Problem, opts: { interaction: 'drag' | 'tap'; explain?: boolean }): S;
  /** 순수 함수. phase에 맞지 않거나 없는 pieceId면 같은 state 객체를 돌려준다. */
  reduce(state: S, action: Action): S;
  pieces(state: S): PieceView[];
  slots(state: S): SlotView[];
}
