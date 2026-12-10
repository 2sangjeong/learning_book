// 목소리 팩 목록·색인·클립 재생기를 앱 전체에서 하나씩 들고 있는 곳(T24).
// 화면은 동기로 speakerFor를 부르므로, 팩 색인은 화면을 열기 전에 ensure로 받아 둔다. 못 받으면 기기 음성으로 간다.
import { COUNT_WORDS, GROUP_WORDS } from '../logic/voice.js';
import type { Api, VoicePackInfo } from './api.js';
import { createClipPlayer, createSharedAudio, type AudioContextLike, type ClipPlayer } from './clipPlayer.js';

export interface VoiceOption {
  value: string;
  label: string;
}

export interface VoiceHub {
  /** 설치된 팩 목록을 다시 읽는다. 실패하면 [] (오류를 던지지 않는다). */
  refresh(): Promise<void>;
  packs(): VoicePackInfo[];
  /** 선택지: 설치된 팩의 label들, 기기 음성, 끔 */
  options(): VoiceOption[];
  /** 설정 값 → 버튼에 보일 이름(모르는 팩은 기기 음성) */
  labelOf(voice: string): string;
  /** 설정 값 → 실제 동작: 'off' | 'device' | 색인을 받아 둔 팩 id. 그 밖은 'device'. */
  effective(voice: string): string;
  clipsFor(choice: string): ClipPlayer | null;
  /** 설정 값이 설치된 팩이면 색인을 받아 클립 재생기를 만들고 COUNT_WORDS를 미리 받는다. 실패는 삼키고 기기 음성으로 간다. */
  ensure(voice: string): Promise<void>;
  /** ensure를 기다리되 ms가 지나면 먼저 돌아온다(색인은 계속 받는다). 그동안은 기기 음성이고, 색인이 오면 이후 화면부터 팩이다. */
  ensureWithin(voice: string, ms: number): Promise<void>;
  /** 사용자 제스처 안에서 동기로 부른다: 앱 오디오를 연다. */
  unlock(): void;
}

export function createVoiceHub(deps: { api: Pick<Api, 'voices' | 'voiceIndex'>; audio?: AudioContextLike; fetch?: typeof fetch }): VoiceHub {
  const audio = deps.audio ?? createSharedAudio();
  const unlocker = createClipPlayer({ packId: '-', index: {}, audio });
  let packs: VoicePackInfo[] = [];
  const players = new Map<string, ClipPlayer>();
  const loading = new Map<string, Promise<void>>();
  const installed = (id: string): boolean => packs.some((p) => p.id === id);

  const hub: VoiceHub = {
    async refresh(): Promise<void> {
      try {
        const list = await deps.api.voices();
        packs = Array.isArray(list) ? list : [];
      } catch {
        packs = [];
      }
    },
    packs: () => packs,
    options: () => [
      ...packs.map((p) => ({ value: p.id, label: p.label })),
      { value: 'device', label: '기기 음성' },
      { value: 'off', label: '끔' },
    ],
    labelOf(voice): string {
      if (voice === 'off') return '끔';
      const pack = packs.find((p) => p.id === voice);
      return pack === undefined ? '기기 음성' : pack.label;
    },
    effective: (voice) => (voice === 'off' || voice === 'device' ? voice : players.has(voice) && installed(voice) ? voice : 'device'),
    clipsFor: (choice) => players.get(choice) ?? null,
    ensure(voice): Promise<void> {
      if (voice === 'off' || voice === 'device' || !installed(voice) || players.has(voice)) return Promise.resolve();
      const running = loading.get(voice);
      if (running !== undefined) return running;
      const p = deps.api
        .voiceIndex(voice)
        .then((r) => {
          const player = createClipPlayer({ packId: voice, index: r.clips, audio, ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }) });
          players.set(voice, player);
          player.prefetch([...COUNT_WORDS, ...GROUP_WORDS]);
        })
        .catch(() => undefined)
        .finally(() => loading.delete(voice));
      loading.set(voice, p);
      return p;
    },
    ensureWithin(voice, ms): Promise<void> {
      return new Promise<void>((resolve) => {
        const watchdog = setTimeout(resolve, ms);
        void hub.ensure(voice).then(() => {
          clearTimeout(watchdog);
          resolve();
        });
      });
    },
    unlock: () => unlocker.unlock(),
  };
  return hub;
}
