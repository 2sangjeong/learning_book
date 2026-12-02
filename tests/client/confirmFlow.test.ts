import { expect, test, vi } from 'vitest';
import { ApiError, AuthExpiredError } from '../../src/client/api.js';
import { CONFIRM_FAILED, confirmUnderstood } from '../../src/client/confirmFlow.js';

function run(confirm: () => Promise<unknown>) {
  const d = { confirm, onDone: vi.fn(), onError: vi.fn(), onAuthExpired: vi.fn() };
  return confirmUnderstood(d).then(() => d);
}

test('confirm: 성공하면 지도로(onDone)', async () => {
  const d = await run(async () => ({}));
  expect(d.onDone).toHaveBeenCalledTimes(1);
  expect(d.onError).not.toHaveBeenCalled();
});

test('confirm: ApiError·연결 끊김이면 문구를 보이고 머문다', async () => {
  for (const err of [new ApiError(409, { error: 'not-ready' }), new TypeError('Failed to fetch')]) {
    const d = await run(async () => { throw err; });
    expect(d.onError).toHaveBeenCalledWith(CONFIRM_FAILED);
    expect(d.onDone).not.toHaveBeenCalled();
    expect(d.onAuthExpired).not.toHaveBeenCalled();
  }
  expect(CONFIRM_FAILED).toBe('확인을 저장하지 못했어요. 다시 해 주세요.');
});

test('confirm: AuthExpiredError는 로그인 만료 화면, PIN을 닫으면(null) 아무 일도 없다', async () => {
  const a = await run(async () => { throw new AuthExpiredError(); });
  expect(a.onAuthExpired).toHaveBeenCalledTimes(1);
  expect(a.onError).not.toHaveBeenCalled();
  const c = await run(async () => null);
  expect(c.onDone).not.toHaveBeenCalled();
  expect(c.onError).not.toHaveBeenCalled();
});
