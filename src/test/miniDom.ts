// Just enough of a DOM for React's client renderer (the tests run without a DOM
// library), plus a way to press what was rendered: `props(el)` is what React
// gave the element, so a test calls its onClick / onChange / onSubmit.
import { vi } from 'vitest';
import { act, type ReactElement } from 'react';

export class El {
  childNodes: El[] = [];
  parentNode: El | null = null;
  style = { setProperty() {} };
  attributes: Record<string, string> = {};
  text = '';
  value = '';
  focused = false;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  constructor(public nodeName: string, public ownerDocument: unknown, public nodeType = 1) {}
  get tagName() { return this.nodeName; }
  get firstChild() { return this.childNodes[0] ?? null; }
  appendChild(c: El) { c.parentNode = this; this.childNodes.push(c); return c; }
  insertBefore(c: El, before: El) { c.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(before), 0, c); return c; }
  removeChild(c: El) { this.childNodes.splice(this.childNodes.indexOf(c), 1); return c; }
  set textContent(v: string) { this.childNodes = []; this.text = v; }
  get textContent(): string { return this.nodeType === 8 ? '' : this.text + this.childNodes.map((c) => c.textContent).join(''); }
  set nodeValue(v: string) { this.text = v; }
  setAttribute(k: string, v: unknown) { this.attributes[k] = String(v); }
  removeAttribute(k: string) { delete this.attributes[k]; }
  addEventListener() {}
  removeEventListener() {}
  focus() { this.focused = true; }
  all(): El[] { return [this, ...this.childNodes.flatMap((c) => c.all())]; }
  querySelectorAll() { return [] as El[]; }
  /** Only `[attr="value"]`. */
  querySelector(selector: string): El | null {
    const m = /^\[([\w-]+)="([^"]*)"\]$/.exec(selector);
    return (m && this.all().find((e) => e.attributes[m[1]] === m[2])) || null;
  }
}

const listeners = new Map<string, Set<() => void>>();
const events = {
  addEventListener(type: string, fn: () => void) { listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)); },
  removeEventListener(type: string, fn: () => void) { listeners.get(type)?.delete(fn); },
};
export const fire = (type: string) => listeners.get(type)?.forEach((fn) => fn());

export function installMiniDom() {
  const doc: Record<string, unknown> = { nodeType: 9, visibilityState: 'visible', activeElement: null, ...events };
  doc.createElement = (tag: string) => new El(tag.toUpperCase(), doc);
  doc.createElementNS = (_ns: string, tag: string) => new El(tag, doc);
  doc.createTextNode = (text: string) => Object.assign(new El('#text', doc, 3), { text });
  doc.createComment = () => new El('#comment', doc, 8);
  const win = {
    document: doc,
    HTMLIFrameElement: class {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ...events,
  };
  doc.body = new El('BODY', doc);
  doc.querySelector = () => null;
  doc.querySelectorAll = () => [];
  doc.defaultView = win;
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
}

export const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));

export async function render(element: ReactElement) {
  const { createRoot } = await import('react-dom/client');
  const box = new El('DIV', document);
  const root = createRoot(box as unknown as Element);
  await act(async () => root.render(element));
  await settle();
  return { box, unmount: () => act(async () => root.unmount()) };
}

type Props = Record<string, any>;
export const props = (el: El): Props =>
  (el as unknown as Record<string, Props>)[Object.keys(el).find((k) => k.startsWith('__reactProps'))!] ?? {};

export function find(box: El, match: (el: El) => boolean): El {
  const el = box.all().find((e) => e.nodeType === 1 && match(e));
  if (!el) throw new Error('not rendered');
  return el;
}

export async function press(el: El, handler: 'onClick' | 'onSubmit' | 'onChange', value?: string) {
  await act(async () => {
    await props(el)[handler]({ preventDefault() {}, stopPropagation() {}, target: { value } });
  });
  await settle();
}
