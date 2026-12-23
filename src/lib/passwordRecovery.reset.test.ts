// NCC#525 — a reset interrupted on the device, or finished in another tab.
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Listener = (event: string, session: { user: { id: string } } | null) => void;
const h = vi.hoisted(() => ({ auth: null as null | Listener, storage: null as null | ((e: unknown) => void) }));
vi.mock('./supabase', () => ({
  supabase: { auth: { onAuthStateChange: (cb: Listener) => { h.auth = cb; return {}; } } },
}));

const memory = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};
let device = memory();

/** The app starting again: same device storage, new session storage. */
async function start() {
  vi.resetModules();
  Object.assign(globalThis, { sessionStorage: memory() });
  return import('./passwordRecovery');
}

beforeEach(() => {
  device = memory();
  Object.assign(globalThis, { localStorage: device });
  vi.stubGlobal('window', { addEventListener: (_: string, fn: (e: unknown) => void) => { h.storage = fn; } });
});

const user = (id: string) => ({ user: { id } });

/** The sign-in screen's path: flag, then the code is verified. */
async function prove() {
  const r = await start();
  r.beginRecovery();
  h.auth!('SIGNED_IN', user('a'));
  return r;
}

describe('an open password reset', () => {
  it('is still asked for after the system closed the app, keeping only the user id', async () => {
    await prove();
    expect([...device.map]).toEqual([['nexus-password-reset-open', 'a']]);
    const again = await start();
    h.auth!('INITIAL_SESSION', user('a'));
    expect(again.isRecoveryPending()).toBe(true);
  });

  it('is over once the password is set, or at sign-out', async () => {
    (await prove()).endRecovery();
    expect((await start()).isRecoveryPending()).toBe(false);
    await prove();
    h.auth!('SIGNED_OUT', null);
    expect((await start()).isRecoveryPending()).toBe(false);
  });

  it('ends in this tab when another tab set the password', async () => {
    const r = await start();
    h.auth!('PASSWORD_RECOVERY', user('a'));
    expect(r.isRecoveryPending()).toBe(true);
    h.storage!({ key: 'nexus-password-reset-open', newValue: null });
    expect(r.isRecoveryPending()).toBe(false);
  });

  it('is not asked of another account', async () => {
    await prove();
    const again = await start();
    h.auth!('SIGNED_IN', user('b'));
    expect(again.isRecoveryPending()).toBe(false);
  });
});
