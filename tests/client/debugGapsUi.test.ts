import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createDebug } from '../../src/client/debug.js';
import { createGapSettings } from '../../src/client/voiceGaps.js';
import type { Route } from '../../src/client/router.js';

// DOM 없이 돌리는 아주 작은 가짜 요소(h()가 쓰는 만큼만).
class FakeEl {
  className = '';
  textContent = '';
  hidden = false;
  value = '';
  attrs = new Map<string, string>();
  listeners = new Map<string, Array<(e: unknown) => void>>();
  children: unknown[] = [];
  constructor(public tag: string) {}
  setAttribute(k: string, v: string): void { this.attrs.set(k, v); }
  addEventListener(t: string, fn: (e: unknown) => void): void { this.listeners.set(t, [...(this.listeners.get(t) ?? []), fn]); }
  append(...c: unknown[]): void { this.children.push(...c); }
  replaceChildren(...c: unknown[]): void { this.children = c; }
  remove(): void {}
  fire(t: string): void { for (const fn of this.listeners.get(t) ?? []) fn({}); }
  find(testid: string): FakeEl | null {
    if (this.attrs.get('data-testid') === testid) return this;
    for (const c of this.children) {
      const r = c instanceof FakeEl ? c.find(testid) : null;
      if (r !== null) return r;
    }
    return null;
  }
}

const mem = (): Storage => {
  const m = new Map<string, string>([['debug', '1']]);
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: () => null, removeItem: (k) => { m.delete(k); }, setItem: (k, v) => { m.set(k, v); } };
};

beforeEach(() => {
  vi.stubGlobal('document', { createElement: (tag: string) => new FakeEl(tag) });
  vi.stubGlobal('window', {});
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => vi.unstubAllGlobals());

function mount(route: Route, available: () => boolean, storage: Storage = mem()) {
  const gaps = createGapSettings(mem());
  const set = vi.spyOn(gaps, 'set');
  const play = vi.fn();
  const availableSpy = vi.fn(available);
  const dbg = createDebug({
    storage, gaps, preview: { available: availableSpy, play }, getRoute: () => route, loadVersion: async () => 'v',
  });
  const host = new FakeEl('div');
  dbg.mount(host as unknown as HTMLElement);
  return { host, set, play, availableSpy, gaps, dbg };
}

test('확인용 화면: 쉼 슬라이더를 움직이면 gaps.set이 불리고 값 표시와 슬라이더가 잘린 값으로 맞춰진다', () => {
  const m = mount({ name: 'map', profileId: 'c' }, () => true);
  const slider = m.host.find('gap-sentence')!;
  slider.value = '800';
  slider.fire('input');
  expect(m.set).toHaveBeenCalledWith({ sentenceGapMs: 800 });
  expect(m.gaps.get().sentenceGapMs).toBe(800);
  const word = m.host.find('gap-word')!;
  word.value = '99999';
  word.fire('input');
  expect(m.set).toHaveBeenLastCalledWith({ wordGapMs: 99999 });
  expect(word.value).toBe('1000'); // 범위 밖은 잘려 슬라이더도 되돌아온다
});

test('확인용 화면: 들어 보기 버튼은 available일 때만 보이고 누르면 preview.play, 그리는 일은 play를 부르지 않는다', () => {
  let ok = false;
  const m = mount({ name: 'map', profileId: 'c' }, () => ok);
  const button = m.host.find('gap-preview')!;
  expect(button.hidden).toBe(true);
  expect(m.play).not.toHaveBeenCalled();
  ok = true;
  m.dbg.setMsToMenu(1); // 다시 그린다
  expect(button.hidden).toBe(false);
  button.fire('click');
  expect(m.play).toHaveBeenCalledTimes(1);
  expect(m.availableSpy.mock.calls.length).toBeGreaterThan(1); // 그릴 때마다 부르지만 부작용은 없어야 한다(voicePreview.test)
});

// --- T28: 접기/펴기 ---
const COLLAPSED_KEY = 'debug.collapsed.v1';
const MAP: Route = { name: 'map', profileId: 'c' };

test('확인용 화면: 접기 버튼은 글자 "접기"로 시작하고, 누르면 "확인"이 되어 내용이 숨고 저장된다', () => {
  const storage = mem();
  const m = mount(MAP, () => true, storage);
  const toggle = m.host.find('debug-collapse')!;
  expect(toggle.textContent).toBe('접기');
  toggle.fire('click');
  expect(toggle.textContent).toBe('확인');
  expect(storage.getItem(COLLAPSED_KEY)).toBe('1');
  expect(m.host.find('gap-controls')!.hidden).toBe(true);
  expect(m.host.find('debug')!.className).toContain('debug-collapsed');
  toggle.fire('click');
  expect(toggle.textContent).toBe('접기');
  expect(storage.getItem(COLLAPSED_KEY)).toBeNull();
  expect(m.host.find('gap-controls')!.hidden).toBe(false);
  expect(m.host.find('debug')!.className).not.toContain('debug-collapsed');
});

test('확인용 화면: 접힌 동안에는 paint가 DOM을 갱신하지 않고, 펴면 바로 다시 그린다', () => {
  const m = mount(MAP, () => true);
  m.host.find('debug-collapse')!.fire('click');
  const calls = m.availableSpy.mock.calls.length;
  m.dbg.setMsToMenu(5); // paint를 부른다
  m.dbg.setMsToMenu(6);
  expect(m.availableSpy.mock.calls.length).toBe(calls);
  m.host.find('debug-collapse')!.fire('click');
  expect(m.availableSpy.mock.calls.length).toBeGreaterThan(calls);
});

test("확인용 화면: 저장값이 '1'이면 접힌 채 시작한다(글자 \"확인\", 내용 숨김)", () => {
  const storage = mem();
  storage.setItem(COLLAPSED_KEY, '1');
  const m = mount(MAP, () => true, storage);
  expect(m.host.find('debug-collapse')!.textContent).toBe('확인');
  expect(m.host.find('gap-controls')!.hidden).toBe(true);
  expect(m.host.find('debug')!.className).toContain('debug-collapsed');
});

test('확인용 화면: 저장소가 막혀도 접기는 그 자리에서 동작한다', () => {
  const storage = mem();
  storage.setItem = () => { throw new Error('blocked'); };
  const m = mount(MAP, () => true, storage);
  const toggle = m.host.find('debug-collapse')!;
  toggle.fire('click');
  expect(toggle.textContent).toBe('확인');
});
