// 잠자기에서 깨어난 뒤 소리 복구(T24 후속 b). iPad(WebKit)는 잠자기·백그라운드 뒤 AudioContext를 interrupted로 돌리거나,
// running으로 보이는데도 소리가 나지 않게 두고, speechSynthesis 큐도 멈춘다. 그래서 깨어난 뒤 첫 터치 안에서 오디오를 새로 열고
// 기기 음성 큐를 비운다. 이미 디코딩한 버퍼는 ClipPlayer가 그대로 쓴다.
export interface AudioRecoveryDeps {
  audio: { reset?(): void };
  device: { cancel(): void };
  /** 평소의 첫 터치 열기(앱 오디오 resume + 무음 재생, 기기 음성 unlock). */
  unlock: () => void;
  /** 지금 화면의 speaker. 없으면 null. */
  currentSpeaker: () => { cancel(): void } | null;
}

export interface AudioRecovery {
  /** 깨어나는 순간: 진행 중인 클립·발화를 끊는다(단계는 다음 말풍선부터 소리가 난다). */
  onWake(): void;
  /** 활성화 이벤트 안에서 동기로 부른다. woke면 오디오를 새로 만들고 기기 음성 큐를 비운 뒤 열고, 아니면 평소 열기만 한다. */
  unlock(woke: boolean): void;
}

export function createAudioRecovery(d: AudioRecoveryDeps): AudioRecovery {
  return {
    onWake(): void {
      d.currentSpeaker()?.cancel();
    },
    unlock(woke): void {
      if (woke) {
        try {
          d.audio.reset?.();
        } catch {
          // 새로 못 만들면 아래 unlock이 기존 컨텍스트로라도 시도한다
        }
        try {
          d.device.cancel();
        } catch {
          // 무시
        }
      }
      d.unlock();
    },
  };
}
