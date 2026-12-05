import { expect, test } from 'vitest';
import { detectDevice } from '../../src/client/device.js';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

test('device: iPad UA → ipad, Mac UA + maxTouchPoints 5 → ipad, Mac UA + 0 → other, Android → android', () => {
  expect(detectDevice({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120', maxTouchPoints: 5 })).toBe('ipad');
  expect(detectDevice({ userAgent: MAC, maxTouchPoints: 5 })).toBe('ipad');
  expect(detectDevice({ userAgent: MAC, maxTouchPoints: 0 })).toBe('other');
  expect(detectDevice({ userAgent: MAC })).toBe('other');
  expect(detectDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/120 Safari/537.36', maxTouchPoints: 5 })).toBe('android');
});
