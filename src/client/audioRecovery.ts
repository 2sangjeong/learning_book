// 잠자기에서 깨어난 뒤 소리 복구(T24 후속 b). iPad(WebKit)는 잠자기·백그라운드 뒤 AudioContext를 interrupted로 돌리거나,
// running으로 보이는데도 소리가 나지 않게 두고, speechSynthesis 큐도 멈춘다. 그래서 깨어난 뒤 첫 터치 안에서 오디오를 새로 열고
// 기기 음성 큐를 비운다. 이미 디코딩한 버퍼는 ClipPlayer가 그대로 쓴다.
// 진행 중인 말(speaker.cancel)은 깨어난 순간이 아니라 이 첫 터치 안에서 reset 바로 뒤에 끊는다: 깨어난 순간에 끊으면 기다리던 say가
// 끝나 컨트롤러가 다음 문장을 옛 컨텍스트에 줄 세우고, 첫 터치에서 그 컨텍스트가 닫히기 때문이다.
export interface AudioRecoveryDeps {
  audio: { reset?(): void };
  device: { cancel(): void };
  /** 평소의 첫 터치 열기(앱 오디오 resume + 무음 재생, 기기 음성 unlock). */
  unlock: () => void;
  /** 지금 화면의 speaker. 없으면 null. */
  currentSpeaker: () => { cancel(): void } | null;
}

export interface AudioRecovery {
  /** 활성화 이벤트 안에서 동기로 부른다. woke면 reset → speaker.cancel → 기기 음성 cancel → 평소 열기, 아니면 평소 열기만. */
  unlock(woke: boolean): void;
}

const quietly = (fn: () => void): void => {
  try {
    fn();
  } catch {
    // 하나가 실패해도 나머지와 열기는 계속한다
  }
};

export function createAudioRecovery(d: AudioRecoveryDeps): AudioRecovery {
  return {
    unlock(woke): void {
      if (woke) {
        quietly(() => d.audio.reset?.());
        quietly(() => d.currentSpeaker()?.cancel());
        quietly(() => d.device.cancel());
      }
      d.unlock();
    },
  };
}
