import { expect, test, vi } from 'vitest';
import { installGestureGuards } from '../../src/client/gestures.js';

function fakeDoc() {
  const handlers = new Map<string, Array<{ fn: (e: unknown) => void; opts: unknown }>>();
  const doc = {
    addEventListener: vi.fn((t: string, fn: (e: unknown) => void, opts?: unknown) => {
      handlers.set(t, [...(handlers.get(t) ?? []), { fn, opts }]);
    }),
    removeEventListener: vi.fn(),
  };
  const fire = (t: string, e: Record<string, unknown> = {}): boolean => {
    const ev = { preventDefault: vi.fn(), ...e };
    for (const h of handlers.get(t) ?? []) h.fn(ev);
    return (ev.preventDefault as ReturnType<typeof vi.fn>).mock.calls.length > 0;
  };
  return { doc: doc as unknown as Document, raw: doc, handlers, fire };
}

test('제스처 막기: 확대·메뉴·더블탭·끌기 기본 동작을 막고, 되돌리면 해제', () => {
  const f = fakeDoc();
  const off = installGestureGuards(f.doc);
  for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'dblclick', 'dragstart', 'selectstart']) {
    expect(f.fire(t), t).toBe(true);
  }
  expect(f.fire('touchmove', { touches: { length: 2 } })).toBe(true);
  expect(f.fire('touchmove', { touches: { length: 1 } })).toBe(false);
  expect(f.handlers.get('touchmove')![0]!.opts).toMatchObject({ passive: false });
  off();
  expect(f.raw.removeEventListener).toHaveBeenCalledTimes(f.raw.addEventListener.mock.calls.length);
});
