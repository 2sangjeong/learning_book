type Child = Node | string | null | undefined | false;
export interface Props {
  class?: string;
  text?: string;
  attrs?: Record<string, string>;
  on?: Record<string, (e: Event) => void>;
}

/** 작은 DOM 만들기 도우미. 인라인 style 속성은 CSP가 막으므로 쓰지 않고, 모양은 class로만 정한다. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class !== undefined) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  for (const [k, v] of Object.entries(props.attrs ?? {})) el.setAttribute(k, v);
  for (const [t, fn] of Object.entries(props.on ?? {})) el.addEventListener(t, fn);
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function button(label: string, onClick: (e: Event) => void, cls = '', attrs: Record<string, string> = {}): HTMLButtonElement {
  return h('button', { class: cls, text: label, attrs: { type: 'button', ...attrs }, on: { click: onClick } });
}

export function clear(el: Element): void {
  el.replaceChildren();
}
