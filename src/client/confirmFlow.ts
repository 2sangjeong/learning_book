import { ApiError, AuthExpiredError } from './api.js';

export const CONFIRM_FAILED = '확인을 저장하지 못했어요. 다시 해 주세요.';

/** "이해했어요": 부모 확인을 저장한다. 실패하면 설명 화면에 머물며 문구를 보이고, 로그인 만료만 전체 화면으로 보낸다. */
export async function confirmUnderstood(d: {
  /** 부모 PIN 확인 후 저장. PIN을 닫아 취소했으면 null */
  confirm: () => Promise<unknown>;
  onDone: () => void;
  onError: (message: string) => void;
  onAuthExpired: () => void;
}): Promise<void> {
  try {
    const r = await d.confirm();
    if (r === null) return; // PIN 패드를 닫음: 그대로 머문다
    d.onDone();
  } catch (e) {
    if (e instanceof AuthExpiredError) d.onAuthExpired();
    else if (e instanceof ApiError && e.status === 409) d.onDone(); // 이미 확인됨(다른 태블릿에서 먼저 눌렀다): 지도에서 진도를 보여 준다
    else d.onError(CONFIRM_FAILED);
  }
}
