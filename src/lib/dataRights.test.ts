import { describe, it, expect, beforeEach, vi } from 'vitest';

// v1.21.1 (limecore#102) — deleting an account never pretends. "Guest or
// account" comes from the device (a stored session, the last signed-in user),
// so a session that cannot be refreshed no longer reads as a guest.

const h = vi.hoisted(() => ({
  session: null as null | { user: { id: string; email?: string } },
  sessionError: null as null | { message: string },
  hang: false,
  stored: null as null | object,
  invokeError: null as null | { message: string },
  invoked: 0,
  signOuts: [] as unknown[],
  // v1.23 (limecore#136)
  bodies: [] as unknown[],
  invokeData: null as unknown,
  signIns: [] as Array<{ email: string; password: string }>,
  signInError: null as null | { message: string; code?: string },
  calls: [] as string[],
}));

vi.mock('./supabase', () => ({
  readStoredSession: async () => h.stored,
  get supabase() {
    return {
      auth: {
        getSession: () =>
          h.hang
            ? new Promise(() => {}) // offline + expired: the refresh never ends (limecore#124)
            : Promise.resolve({ data: { session: h.session }, error: h.sessionError }),
        signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
          h.calls.push('signIn');
          h.signIns.push({ email, password });
          return { data: {}, error: h.signInError };
        },
        signOut: async (opts: unknown) => {
          h.signOuts.push(opts);
          return { error: null };
        },
      },
      functions: {
        invoke: async (_name: string, opts: { body: unknown }) => {
          h.calls.push('invoke');
          h.invoked++;
          h.bodies.push(opts.body);
          return { data: h.invokeData, error: h.invokeError };
        },
      },
    };
  },
}));

// limecore#103/#114: capture what would be written instead of a picker.
const saved = vi.hoisted(() => ({ files: [] as { name: string; data: string }[], cancel: false }));
vi.mock('./saveFile', () => ({
  saveTextFile: async (name: string, data: string) => {
    if (saved.cancel) return false;
    saved.files.push({ name, data });
    return true;
  },
}));

// Native Preferences, holding what a signed-in device with a PIN holds.
const JWT = 'eyJhbGciOiJFUzI1NiIsImtpZCI6ImFiYyJ9.eyJzdWIiOiJ1c2VyLTEiLCJzZXNzaW9uX2lkIjoicyJ9.c2lnbmF0dXJlLWJ5dGVzLWhlcmU'; // pragma: allowlist secret (a fake session token for the export test)
const prefs = vi.hoisted(() => new Map<string, string>());
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    keys: async () => ({ keys: [...prefs.keys()] }),
    get: async ({ key }: { key: string }) => ({ value: prefs.get(key) ?? null }),
  },
}));

const { deleteAccount, downloadExport, exportableSetting, SESSION_CHECK_MS, canReauthWithPassword, ReauthFailedError } = await import('./dataRights');
const { LAST_USER_KEY } = await import('./adoptionChoice');

// navigator.onLine, switchable per test (Node has no navigator by default).
function setOnline(on: boolean) {
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: on }, configurable: true, writable: true });
}

let wiped = 0;
const clearLocal = async () => {
  wiped++;
};

beforeEach(() => {
  localStorage.clear();
  Object.assign(h, {
    session: null, sessionError: null, hang: false, stored: null, invokeError: null, invoked: 0, signOuts: [],
    bodies: [], invokeData: null, signIns: [], signInError: null, calls: [],
  });
  setOnline(true);
  wiped = 0;
});

describe('deleteAccount', () => {
  it('refuses and wipes nothing when an account is recorded but the session is gone', async () => {
    localStorage.setItem(LAST_USER_KEY, 'user-1');
    expect(await deleteAccount({ clearLocal })).toEqual({ deleted: 'nothing', reason: 'signed-out' });
    expect(wiped).toBe(0);
    expect(h.invoked).toBe(0);
  });

  it('refuses when a session is stored but cannot be refreshed', async () => {
    h.stored = { user: { id: 'user-1' }, refresh_token: 'r' };
    h.sessionError = { message: 'Invalid Refresh Token' };
    expect((await deleteAccount({ clearLocal })).deleted).toBe('nothing');
    expect(wiped).toBe(0);
    expect(h.invoked).toBe(0);
  });

  it('refuses on a getSession error even with nothing recorded', async () => {
    h.sessionError = { message: 'Failed to fetch' };
    expect((await deleteAccount({ clearLocal })).deleted).toBe('nothing');
    expect(wiped).toBe(0);
  });

  it('wipes the device for a real guest and says there was no account', async () => {
    expect(await deleteAccount({ clearLocal })).toEqual({ deleted: 'local' });
    expect(wiped).toBe(1);
    expect(h.invoked).toBe(0);
  });

  it('treats the guest marker as a guest', async () => {
    localStorage.setItem(LAST_USER_KEY, 'guest');
    expect((await deleteAccount({ clearLocal })).deleted).toBe('local');
    expect(wiped).toBe(1);
  });

  it('deletes the account, then removes the stored session locally and wipes', async () => {
    h.session = { user: { id: 'user-1' } };
    expect(await deleteAccount({ clearLocal })).toEqual({ deleted: 'account' });
    expect(h.invoked).toBe(1);
    expect(h.signOuts).toEqual([{ scope: 'local' }]);
    expect(wiped).toBe(1);
  });

  it('wipes nothing when the server refuses', async () => {
    h.session = { user: { id: 'user-1' } };
    h.invokeError = { message: 'boom' };
    await expect(deleteAccount({ clearLocal })).rejects.toThrow('boom');
    expect(wiped).toBe(0);
    expect(h.signOuts).toEqual([]);
  });
});

describe('deleteAccount, re-authentication (limecore#136)', () => {
  const user = { id: 'u1', email: 'a@example.com' };

  it('sends { confirm, v: 2 }', async () => {
    h.session = { user };
    await deleteAccount({ clearLocal });
    expect(h.bodies).toEqual([{ confirm: true, v: 2 }]);
  });

  it('with a password: signs in again as the same email first, then deletes at once', async () => {
    h.session = { user };
    expect(await deleteAccount({ clearLocal, password: 'pw' })).toEqual({ deleted: 'account' });
    expect(h.signIns).toEqual([{ email: 'a@example.com', password: 'pw' }]);
    expect(h.calls).toEqual(['signIn', 'invoke']);
    expect(wiped).toBe(1);
  });

  it('a wrong password sends nothing and wipes nothing', async () => {
    h.session = { user };
    h.signInError = { message: 'Invalid login credentials', code: 'invalid_credentials' };
    const p = deleteAccount({ clearLocal, password: 'nope' });
    await expect(p).rejects.toBeInstanceOf(ReauthFailedError);
    expect(h.invoked).toBe(0);
    expect(wiped).toBe(0);
    expect(h.signOuts).toEqual([]);
  });

  it('{ scheduled: true }: wipes the device, signs out locally, and says scheduled', async () => {
    h.session = { user };
    h.invokeData = { scheduled: true };
    expect(await deleteAccount({ clearLocal })).toEqual({ deleted: 'scheduled' });
    expect(h.signIns).toEqual([]);
    expect(h.signOuts).toEqual([{ scope: 'local' }]);
    expect(wiped).toBe(1);
  });

  it('an older server answer (no scheduled flag) reads as an immediate delete', async () => {
    h.session = { user };
    h.invokeData = { success: true };
    expect(await deleteAccount({ clearLocal })).toEqual({ deleted: 'account' });
    h.invokeData = null;
    expect(await deleteAccount({ clearLocal })).toEqual({ deleted: 'account' });
  });

  it('a server error after a good password still wipes nothing', async () => {
    h.session = { user };
    h.invokeError = { message: 'boom' };
    await expect(deleteAccount({ clearLocal, password: 'pw' })).rejects.toThrow('boom');
    expect(wiped).toBe(0);
  });

  it('canReauthWithPassword: email accounts yes, Google-only no', () => {
    expect(canReauthWithPassword({ email: 'a@x', app_metadata: { providers: ['email'] } })).toBe(true);
    expect(canReauthWithPassword({ email: 'a@x', app_metadata: { providers: ['google', 'email'] } })).toBe(true);
    expect(canReauthWithPassword({ email: 'a@x', identities: [{ provider: 'email' }] })).toBe(true);
    expect(canReauthWithPassword({ email: 'a@x', app_metadata: { providers: ['google'] }, identities: [{ provider: 'google' }] })).toBe(false);
    expect(canReauthWithPassword({ app_metadata: { providers: ['email'] } })).toBe(false);
    expect(canReauthWithPassword(null)).toBe(false);
  });
});

describe('deleteAccount, bounded (limecore#124)', () => {
  it('a getSession that never returns is refused within the bound: no call, no wipe', async () => {
    vi.useFakeTimers();
    try {
      h.hang = true;
      h.stored = { user: { id: 'user-1' }, refresh_token: 'r' };
      const pending = deleteAccount({ clearLocal });
      await vi.advanceTimersByTimeAsync(SESSION_CHECK_MS);
      expect(await pending).toEqual({ deleted: 'nothing', reason: 'signed-out' });
      expect(h.invoked).toBe(0);
      expect(wiped).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('offline with an account recorded: refused at once, getSession never asked', async () => {
    setOnline(false);
    h.hang = true; // would hang if it were asked
    localStorage.setItem(LAST_USER_KEY, 'user-1');
    expect(await deleteAccount({ clearLocal })).toEqual({ deleted: 'nothing', reason: 'signed-out' });
    expect(h.invoked).toBe(0);
    expect(wiped).toBe(0);
  });

  it('offline as a real guest: the device is still wiped (no network needed)', async () => {
    setOnline(false);
    h.hang = true;
    expect(await deleteAccount({ clearLocal })).toEqual({ deleted: 'local' });
    expect(wiped).toBe(1);
  });
});

describe('export file (limecore#103, #114)', () => {
  beforeEach(() => {
    saved.files = [];
    saved.cancel = false;
    prefs.clear();
    const session = JSON.stringify({ access_token: JWT, refresh_token: 'r3fr3sh', user: { id: 'user-1' } });
    prefs.set('nexus-supabase-session', session);
    prefs.set('suite.sso.session', session);
    prefs.set('suite.sso.session.publishedAt', '1763290000000');
    prefs.set('auth.pin', 'v3:aXY=:Y2lwaGVy');
    prefs.set('auth.pinFailedAttempts', '2');
    prefs.set('auth.pinLastFailAt', '1763290000000');
    prefs.set('apikey_finnhub', 'abcdef0123456789abcdef0123456789abcdef01');
    prefs.set('settings.baseCurrency', 'EUR');
    prefs.set('auth.autoLockMin', '5');
    // An allowed key holding a token-shaped value is dropped too.
    prefs.set('settings.someToken', JWT);
    localStorage.setItem('nexus.theme', 'dark');
    localStorage.setItem('sb-hkktorzhaqnfqsnlstda-auth-token', JSON.stringify({ access_token: JWT }));
  });

  const exported = async () => {
    expect(await downloadExport(null)).toMatch(/^nexus-export-\d{4}-\d{2}-\d{2}\.json$/);
    return saved.files[0];
  };

  it('keeps known preferences and nothing that looks like a token, session or PIN', async () => {
    const file = await exported();
    const payload = JSON.parse(file.data);
    expect(payload.settings).toEqual({ 'settings.baseCurrency': 'EUR', 'auth.autoLockMin': '5', 'nexus.theme': 'dark' });
    for (const [k, v] of Object.entries(payload.settings as Record<string, string>)) {
      expect(k).not.toMatch(/session|token|sso|pin|apikey|auth-token/i);
      expect(v).not.toMatch(/eyJ|token|r3fr3sh|v3:/);
    }
    // And nowhere in the file at all.
    expect(file.data).not.toMatch(/eyJ[\w-]+\.|access_token|refresh_token|r3fr3sh|auth\.pin|suite\.sso/);
  });

  it('leaves the sync queue out', async () => {
    const payload = JSON.parse((await exported()).data);
    expect(payload.data).not.toHaveProperty('syncQueue');
    expect(payload.excluded).toHaveProperty('syncQueue');
  });

  it('returns null when the picker is cancelled', async () => {
    saved.cancel = true;
    expect(await downloadExport(null)).toBeNull();
  });

  it('allowlist refuses credential keys outright', () => {
    for (const k of ['auth.pin', 'auth.pinFailedAttempts', 'nexus-supabase-session', 'suite.sso.session', 'apikey_finnhub']) {
      expect(exportableSetting(k, 'x')).toBe(false);
    }
  });
});
