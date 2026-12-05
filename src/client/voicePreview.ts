// 확인용 화면의 "들어 보기"(T26). available은 확인용 화면이 1초마다 그릴 때 부르므로 부작용이 없어야 한다:
// speaker를 만들거나 바꾸거나 cancel하지 않고, 팩의 클립 재생기에 문장이 있는지만 읽는다. speaker는 누를 때(지도 화면)만 잡는다.
import { speechKey } from '../logic/voice.js';
import type { Route } from './router.js';
import type { Speaker } from './speech.js';

export interface VoicePreviewDeps {
  getRoute: () => Route;
  profiles: () => ReadonlyArray<{ id: string; settings: { voice: string } }>;
  effective: (voice: string) => string;
  clipsFor: (choice: string) => { has(key: string): boolean } | null;
  speakerFor: (p: never) => Pick<Speaker, 'cancel' | 'hasClips' | 'say' | 'count'>;
  lines: readonly string[];
  count: readonly string[];
}

export function createVoicePreview(d: VoicePreviewDeps): { available(): boolean; play(): void } {
  const texts = [...d.lines, ...d.count];
  const profileOnMap = () => {
    const route = d.getRoute();
    return route.name === 'map' ? d.profiles().find((x) => x.id === route.profileId) : undefined;
  };
  return {
    available(): boolean {
      const p = profileOnMap();
      if (p === undefined) return false;
      const clips = d.clipsFor(d.effective(p.settings.voice));
      return clips !== null && texts.every((t) => clips.has(speechKey(t)));
    },
    play(): void {
      const p = profileOnMap();
      if (p === undefined) return;
      const sp = d.speakerFor(p as never);
      if (!sp.hasClips(texts)) return;
      sp.cancel();
      for (const speech of d.lines) void sp.say({ display: speech, speech, voices: [] });
      const beat = sp.count([...d.count]);
      void (async () => {
        for (let i = 0; i < d.count.length; i++) await beat(i);
      })();
    },
  };
}
