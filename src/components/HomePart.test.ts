// NCC#484 — a widget that throws is left out, the rest of Home stays, and the
// error is reported under the same consent rule as the app-wide error screen.
// The tests run without a DOM library, so this renders into just enough of one
// for React's client renderer: error boundaries do not run on the server.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { act, createElement, Suspense, useEffect } from 'react';

const sent = vi.hoisted(() => [] as { error_name: string; message: string }[]);
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u' } } } }) },
    from: () => ({ insert: async (row: (typeof sent)[number]) => (sent.push(row), { error: null }) }),
  },
}));

class El {
  nodeType: number;
  childNodes: El[] = [];
  parentNode: El | null = null;
  style = {};
  text = '';
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  constructor(public nodeName: string, public ownerDocument: unknown, nodeType = 1) {
    this.nodeType = nodeType;
  }
  get tagName() { return this.nodeName; }
  appendChild(c: El) { c.parentNode = this; this.childNodes.push(c); return c; }
  insertBefore(c: El, before: El) { c.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(before), 0, c); return c; }
  removeChild(c: El) { this.childNodes.splice(this.childNodes.indexOf(c), 1); return c; }
  set textContent(v: string) { this.childNodes = []; this.text = v; }
  get textContent(): string { return this.text + this.childNodes.map((c) => c.textContent).join(''); }
  setAttribute() {}
  removeAttribute() {}
  addEventListener() {}
  removeEventListener() {}
}

const doc: Record<string, unknown> = { nodeType: 9, addEventListener() {}, removeEventListener() {} };
doc.createElement = (tag: string) => new El(tag.toUpperCase(), doc);
doc.createTextNode = (text: string) => Object.assign(new El('#text', doc, 3), { text });
const listeners = new Map<string, Set<() => void>>();
const win = {
  document: doc,
  HTMLIFrameElement: class {},
  addEventListener(type: string, fn: () => void) { listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)); },
  removeEventListener(type: string, fn: () => void) { listeners.get(type)?.delete(fn); },
};
doc.defaultView = win;

beforeAll(() => {
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const reports = await import('../lib/errorReports');

async function renderHome() {
  const { createRoot } = await import('react-dom/client');
  const { default: HomePart } = await import('./HomePart');
  const Broken = () => { throw new TypeError('widget broke'); };
  const widget = (child: ReturnType<typeof createElement>) => createElement(HomePart, { children: child });
  const box = new El('DIV', doc);
  const root = createRoot(box as unknown as Element);
  await act(async () => {
    root.render(createElement('div', null,
      widget(createElement('p', null, 'habits')),
      widget(createElement(Broken)),
      widget(createElement('p', null, 'tasks'))));
  });
  await act(() => new Promise((r) => setTimeout(r, 0)));
  const text = box.textContent;
  await act(async () => root.unmount());
  return text;
}

beforeEach(() => {
  sent.length = 0;
  reports.resetErrorReportsForTests();
});

describe('a Home widget that throws', () => {
  it('is reported when error reports are on, and the other widgets stay', async () => {
    reports.setErrorReportsEnabled(true);
    expect(await renderHome()).toBe('habitstasks');
    expect(sent.map((r) => [r.error_name, r.message])).toEqual([['TypeError', 'widget broke']]);
  });

  it('sends nothing when they are off', async () => {
    reports.setErrorReportsEnabled(false);
    expect(await renderHome()).toBe('habitstasks');
    expect(sent).toEqual([]);
  });
});

// NCC#510 — React keeps a rejected lazy() for good; Home's parts are tried
// again when Home is opened again, and when the browser comes back online.
describe('a Home part whose chunk failed to load', () => {
  async function setup() {
    const { createRoot } = await import('react-dom/client');
    const { default: HomePart } = await import('./HomePart');
    const { homeLazy } = await import('../lib/homeLazy');
    const net = { up: false, neighbourMounts: 0 };
    const Today = homeLazy(async () => {
      if (!net.up) throw new TypeError('Failed to fetch dynamically imported module');
      return { default: () => createElement('p', null, 'today') };
    });
    const Neighbour = () => {
      useEffect(() => void net.neighbourMounts++, []);
      return createElement('p', null, 'tasks');
    };
    const part = (child: ReturnType<typeof createElement>) =>
      createElement(HomePart, { children: createElement(Suspense, { fallback: null }, child) });
    const settle = () => act(() => new Promise((r) => setTimeout(r, 5)));
    const openHome = async () => {
      const box = new El('DIV', doc);
      const root = createRoot(box as unknown as Element);
      await act(async () => root.render(createElement('div', null, part(createElement(Today)), part(createElement(Neighbour)))));
      await settle();
      return { box, root, settle };
    };
    return { net, openHome };
  }

  it('is loaded again the next time Home opens', async () => {
    const { net, openHome } = await setup();
    const first = await openHome();
    expect(first.box.textContent).toBe('tasks');
    await act(async () => first.root.unmount());
    net.up = true;
    const second = await openHome();
    expect(second.box.textContent).toBe('todaytasks');
    await act(async () => second.root.unmount());
  });

  it('comes back when the browser is online again, without restarting the others', async () => {
    const { net, openHome } = await setup();
    const home = await openHome();
    expect(home.box.textContent).toBe('tasks');
    net.up = true;
    await act(async () => listeners.get('online')?.forEach((fn) => fn()));
    await home.settle();
    expect(home.box.textContent).toBe('todaytasks');
    expect(net.neighbourMounts).toBe(1);
    await act(async () => home.root.unmount());
  });
});

