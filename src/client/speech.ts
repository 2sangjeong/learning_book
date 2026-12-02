// 말풍선 읽어 주기(Web Speech). 한국어 음성이 없거나 꺼져 있으면 조용히 건너뛴다.
import type { RenderedLine } from '../logic/lines.js';

export interface Speaker {
  readonly available: boolean;
  /** speak를 부른 같은 동기 구간에서 시작한다(iOS는 사용자 제스처 안의 speak만 소리를 낸다). 앞 말을 끊지 않고 줄을 선다(브라우저가 차례로 읽는다).
   *  이 말이 끝나면(또는 제한 시간 뒤, cancel되면) resolve한다. 항상 끝난다. */
  say(line: RenderedLine): Promise<void>;
  cancel(): void;
  /** 첫 터치 안에서 부르면 이후 소리가 나도록 오디오를 연다. */
  unlock(): void;
}

export interface SpeakerOptions {
  enabled: boolean;
  synth?: SpeechSynthesis | null;
  utterance?: (text: string) => SpeechSynthesisUtterance;
  /** 음성이 끝났다는 알림이 오지 않아도 이 시간 뒤에는 say를 끝낸다. */
  maxMs?: number;
}

const isKo = (v: SpeechSynthesisVoice): boolean => v.lang.toLowerCase().replace('_', '-').startsWith('ko');

export function createSpeaker(opts: SpeakerOptions): Speaker {
  const synth: SpeechSynthesis | null = opts.synth !== undefined ? opts.synth : typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
  const makeUtterance = opts.utterance ?? ((text: string): SpeechSynthesisUtterance => new SpeechSynthesisUtterance(text));
  const maxMs = opts.maxMs ?? 20_000;
  const pending = new Set<() => void>(); // 아직 끝나지 않은 say들(대기 중인 것 포함)

  // 음성 목록은 늦게 채워질 수 있어 부를 때마다 읽는다. localService 음성을 먼저 쓴다.
  const pickVoice = (): SpeechSynthesisVoice | null => {
    if (synth === null) return null;
    const ko = synth.getVoices().filter(isKo);
    return ko.find((v) => v.localService) ?? ko[0] ?? null;
  };

  const speaker: Speaker = {
    get available(): boolean {
      return opts.enabled && pickVoice() !== null;
    },
    say(line): Promise<void> {
      const text = line.speech.trim();
      if (!opts.enabled || synth === null || text === '' || pickVoice() === null) return Promise.resolve();
      return new Promise<void>((resolve) => {
        let done = false;
        const finish = (): void => {
          if (done) return;
          done = true;
          clearTimeout(watchdog);
          pending.delete(finish);
          resolve();
        };
        const watchdog = setTimeout(finish, maxMs);
        try {
          pending.add(finish);
          const u = makeUtterance(text);
          u.lang = 'ko-KR';
          const v = pickVoice();
          if (v !== null) u.voice = v;
          u.onend = finish;
          u.onerror = finish;
          synth.speak(u);
        } catch {
          finish();
        }
      });
    },
    cancel(): void {
      try {
        synth?.cancel();
      } catch {
        // 무시
      }
      for (const finish of [...pending]) finish();
    },
    unlock(): void {
      if (!opts.enabled || synth === null) return;
      try {
        const u = makeUtterance(' ');
        u.lang = 'ko-KR';
        u.volume = 0;
        synth.speak(u);
      } catch {
        // 무시
      }
    },
  };
  return speaker;
}
