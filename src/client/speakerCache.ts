// 아이마다 말하기 도구를 하나 두되, 목소리(끔·기기 음성·부모 목소리)를 바꾸면 바로 새로 만든다(새로고침을 기다리지 않는다).
import type { ProfileInfo } from './api.js';
import type { Speaker } from './speech.js';

/**
 * make(choice): choice는 resolve가 돌려준 값이다. resolve는 설정 값을 실제로 쓸 수 있는 값으로 바꾼다
 * (설치되지 않았거나 아직 색인을 못 받은 팩 → 'device'). 기본은 설정 값 그대로.
 */
export function createSpeakerCache(
  make: (choice: string) => Speaker,
  resolve: (voice: string) => string = (v) => v,
): (p: ProfileInfo) => Speaker {
  let cached: { profileId: string; choice: string; speaker: Speaker } | null = null;
  return (p) => {
    const choice = resolve(p.settings.voice);
    if (cached === null || cached.profileId !== p.id || cached.choice !== choice) {
      cached?.speaker.cancel(); // 앞 음성이 남아 새 설정을 어기지 않게 한다
      cached = { profileId: p.id, choice, speaker: make(choice) };
    }
    return cached.speaker;
  };
}
