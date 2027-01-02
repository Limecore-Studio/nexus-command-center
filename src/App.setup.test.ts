// NCC#594, NCC#592 — a new account goes from the loading screen to the setup
// without seeing the empty app, and a new session object never restarts it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement, useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { El, installMiniDom, render, settle } from './test/miniDom';

const calls = vi.hoisted(() => ({
  log: [] as string[],
  setupMounts: 0,
  /** Resolves the account's row; null never answers. */
  answer: null as null | ((row: unknown) => void),
  profile: null as null | ((row: unknown) => void),
}));

vi.mock('./lib/supabase', () => {
  const pending = (slot: 'answer' | 'profile') => {
    const q = {
      eq: () => q,
      maybeSingle: () => new Promise((r) => { calls[slot] = (data) => r({ data, error: null }); }),
    };
    return q;
  };
  return {
    OAUTH_FAILED_EVENT: 'x',
    SUPABASE_URL: 'http://localhost',
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: 'u-1' } } }), onAuthStateChange() {} },
      from: () => ({
        select: (cols: string) => pending(cols === 'ncc_onboarded' ? 'answer' : 'profile'),
        upsert: async () => ({ error: null }),
      }),
    },
  };
});
vi.mock('./lib/adoptionChoice', () => ({ evaluateAdoption: async () => 'clear', evaluateGuestAdoption: async () => 'clear' }));
vi.mock('./lib/liveSync', () => ({ startLive: () => void calls.log.push('live'), stopLive() {} }));
vi.mock('./lib/startPull', () => ({ startPull: async () => (calls.log.push('fetch'), ['habits']) }));
vi.mock('./lib/cloudSync', () => ({ notePulled: (_u: string, t: string[]) => void calls.log.push(`noted ${t}`) }));
vi.mock('./lib/appOpens', () => ({ watchAppOpens: () => () => {} }));
vi.mock('./lib/guestMode', () => ({ isGuestMode: async () => false, isGuestModeKnown: () => false, setGuestMode: async () => {} }));
vi.mock('./components/AppShell', () => ({ default: () => 'the app' }));
vi.mock('./screens/Dashboard', () => ({ default: () => null }));
vi.mock('./components/ReferralPrompt', () => ({ default: () => null }));
vi.mock('./components/NotificationsExplainerModal', () => ({ default: () => null }));
vi.mock('./screens/Onboarding', () => ({
  default: function Setup() {
    useEffect(() => void calls.setupMounts++, []);
    return 'the setup';
  },
}));

installMiniDom();
// The text size setting is applied to the page.
const html = new El('HTML', document);
Object.assign(html.style, { removeProperty() {} });
Object.assign(document, { documentElement: html });
const { useSessionStore } = await import('./store/useSessionStore');
const { useAuthStore } = await import('./store/useAuthStore');
const { useSyncStore } = await import('./store/useSyncStore');
const { useAdoptionGate } = await import('./lib/adoptionGate');
const { SETUP_WAIT_MS } = await import('./lib/onboarding');
const { default: App } = await import('./App');

const session = () => ({ user: { id: 'u-1' }, access_token: crypto.randomUUID() }) as never;
const newSession = () => act(async () => useSessionStore.setState({ session: session() }));
/** Lazy chunks take a moment the first time. */
const until = async (check: () => void) => {
  for (let i = 0; i < 100; i++) {
    try {
      return check();
    } catch {
      await settle();
    }
  }
  check();
};
let view: Awaited<ReturnType<typeof render>>;
const open = async () => {
  view = await render(createElement(MemoryRouter, null, createElement(App)));
  // The start code has run: the account has been asked, or never will be.
  await until(() => expect(calls.profile).not.toBeNull());
  return view.box;
};

beforeEach(() => {
  localStorage.clear();
  Object.assign(calls, { log: [], setupMounts: 0, answer: null, profile: null });
  useAdoptionGate.setState({ userId: null, status: 'checking' });
  useSessionStore.setState({ session: session(), user: { id: 'u-1' } as never, loading: false, initialized: true, init: async () => {} });
  useAuthStore.setState({ unlocked: true, ready: true, init: async () => {} });
  useSyncStore.setState({ init() {}, syncNow: async () => void calls.log.push('sync') });
});
afterEach(async () => {
  await view.unmount();
});

describe('a signed-in start on a device that has not been set up', () => {
  it('waits on the loading screen, then shows the setup', async () => {
    const box = await open();
    expect(box.textContent).not.toContain('the app');
    expect(box.textContent).not.toContain('the setup');

    await act(async () => calls.answer!(null));
    await settle();
    expect(box.textContent).not.toContain('the app');

    await act(async () => calls.profile!(null));
    await until(() => expect(box.textContent).toContain('the setup'));
  });

  it('opens the app for an account that has done the setup elsewhere', async () => {
    const box = await open();
    await act(async () => calls.answer!({ ncc_onboarded: true }));
    await settle();
    await until(() => expect(box.textContent).toContain('the app'));
    expect(calls.setupMounts).toBe(0);
  });

  it('keeps the setup where it was when the session object changes', async () => {
    const box = await open();
    await act(async () => (calls.answer!(null), calls.profile!(null)));
    await until(() => expect(calls.setupMounts).toBe(1));

    await newSession();
    expect(box.textContent).toContain('the setup');
    await settle();
    expect(calls.setupMounts).toBe(1);
  });

  it('stops waiting when nothing answers, and a late yes still opens the app', async () => {
    // Only the long wait is skipped; everything else keeps its real timers.
    const real = globalThis.setTimeout;
    let limit = () => {};
    vi.stubGlobal('setTimeout', ((fn: () => void, ms?: number, ...rest: unknown[]) =>
      ms === SETUP_WAIT_MS ? ((limit = fn), 0) : real(fn, ms, ...rest)) as typeof setTimeout);
    const box = await open();
    expect(box.textContent).not.toContain('the setup');
    await act(async () => limit());
    await until(() => expect(box.textContent).toContain('the setup'));

    await act(async () => calls.answer!({ ncc_onboarded: true }));
    await until(() => expect(box.textContent).toContain('the app'));
    vi.stubGlobal('setTimeout', real);
  });
});

describe('a signed-in start on a device that has been set up', () => {
  it('opens the app at once, with no answer from the server', async () => {
    localStorage.setItem('ncc.onboarded', '1');
    const box = await open();
    await until(() => expect(box.textContent).toContain('the app'));
  });

  it('opens live sync first, then fetches, then runs the full sync', async () => {
    localStorage.setItem('ncc.onboarded', '1');
    await open();
    await until(() => expect(calls.log).toEqual(['live', 'fetch']));
    await act(async () => calls.profile!(null));
    await settle();
    await until(() => expect(calls.log).toEqual(['live', 'fetch', 'noted habits', 'sync']));
  });
});
