import { webcrypto } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { newId } from '../../src/client/ids.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('newId: crypto.randomUUID가 없어도 UUID v4 형식, 10,000개 중복 0', () => {
  // 비보안 출처(LAN http)에서는 randomUUID가 없다: getRandomValues만 있는 crypto를 흉내 낸다.
  vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => webcrypto.getRandomValues(a) });
  expect((globalThis.crypto as { randomUUID?: unknown }).randomUUID).toBeUndefined();
  const seen = new Set<string>();
  for (let i = 0; i < 10_000; i++) {
    const id = newId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    seen.add(id);
  }
  expect(seen.size).toBe(10_000);
});
