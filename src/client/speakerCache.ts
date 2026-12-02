// 아이마다 말하기 도구를 하나 두되, 설정에서 음성을 켜고 끄면 바로 새로 만든다(새로고침을 기다리지 않는다).
import type { ProfileInfo } from './api.js';
import type { Speaker } from './speech.js';

export function createSpeakerCache(make: (enabled: boolean) => Speaker): (p: ProfileInfo) => Speaker {
  let cached: { profileId: string; enabled: boolean; speaker: Speaker } | null = null;
  return (p) => {
    const enabled = p.settings.voice;
    if (cached === null || cached.profileId !== p.id || cached.enabled !== enabled) {
      cached?.speaker.cancel(); // 앞 음성이 남아 새 설정을 어기지 않게 한다
      cached = { profileId: p.id, enabled, speaker: make(enabled) };
    }
    return cached.speaker;
  };
}
