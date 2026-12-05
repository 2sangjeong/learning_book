import type { Device } from '../logic/events.js';

/** iPadOS의 Safari·Chrome은 기본으로 Mac UA를 보내므로, Mac이면서 터치 점이 둘 이상이면 iPad다. */
export function detectDevice(nav: { userAgent: string; maxTouchPoints?: number }): Device {
  const ua = nav.userAgent;
  if (/iPad/.test(ua)) return 'ipad';
  if (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1) return 'ipad';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}
