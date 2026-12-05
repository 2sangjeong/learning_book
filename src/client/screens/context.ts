import type { ContentDoc } from '../../content/types.js';
import type { Device } from '../../logic/events.js';
import type { ActivityType } from '../../logic/problem.js';
import type { Api, ProfileInfo } from '../api.js';
import type { AuthGate } from '../authGate.js';
import type { Debug } from '../debug.js';
import type { Outbox } from '../outbox.js';
import type { Route } from '../router.js';
import type { Speaker } from '../speech.js';
import type { VoiceHub } from '../voiceHub.js';
import type { ActivityView } from '../view3d/contract.js';

/** 화면들이 함께 쓰는 것. main.ts가 만든다. */
export interface Ctx {
  api: Api;
  root: HTMLElement;
  content: ContentDoc;
  profiles: ProfileInfo[];
  refreshProfiles(): Promise<void>;
  go(r: Route): void;
  /** 부모 토큰. 없거나 만료면 PIN 패드를 띄워 받는다. 닫으면 null. */
  requireParent(): Promise<string | null>;
  /** 방금 PIN을 정하며 받은 토큰을 이어서 쓴다 */
  adoptParentToken(token: string, expiresInSec: number): void;
  /** 부모 API를 부르는 도우미: 토큰을 받아 fn을 부르고, 서버가 403이면 한 번 다시 묻는다. 취소하면 null. */
  withParent<T>(fn: (token: string) => Promise<T>): Promise<T | null>;
  /** "어른" 버튼: PIN → 부모 보기/설정 고르기 */
  openAdult(profileId: string): void;
  outbox: Outbox;
  device: Device;
  gate: AuthGate;
  debug: Debug;
  makeView(type: ActivityType, interaction: 'drag' | 'tap'): ActivityView;
  /** 설치된 목소리 팩·선택지·이름(지도의 목소리 고르기). */
  voices: VoiceHub;
  /** 터치 안에서 동기로 부른다: 앱 오디오와 기기 음성을 연다(voice가 'off'면 기기 음성은 그대로). */
  unlockVoice(voice: string): void;
  /** 아이를 고르는 첫 터치 안에서 부른다: 그 아이의 목소리 설정에 맞게 오디오를 연다. */
  unlockSpeaker(profile: ProfileInfo): void;
  speakerFor(profile: ProfileInfo): Speaker;
  /** 메뉴가 처음 그려졌음을 알린다(K2). */
  menuShown(): void;
  /** 오류 처리: 로그인 만료는 전체 화면, 그 밖은 다시 해 보기 화면 */
  fail(e: unknown, retry: () => void): void;
}

export interface Screen {
  unmount?(): void;
}
