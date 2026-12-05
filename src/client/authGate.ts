// 로그인 만료 화면(엄마아빠를 불러주세요). 한 번만 띄우고, 버튼은 페이지를 다시 연다.
export interface AuthGateView {
  title: string;
  detail: string;
  buttonLabel: string;
  onButton: () => void;
}

export interface AuthGate {
  trip(): void;
  tripped(): boolean;
}

export function createAuthGate(deps: { show: (v: AuthGateView) => void; reload: () => void }): AuthGate {
  let on = false;
  return {
    trip(): void {
      if (on) return;
      on = true;
      deps.show({
        title: '엄마아빠를 불러주세요',
        detail: '다시 열면 이어서 할 수 있어요',
        buttonLabel: '다시 열기',
        onButton: deps.reload,
      });
    },
    tripped: () => on,
  };
}
