// limecore#147 — a password reset that has not set the new password yet.
//
// Proving the mailbox, by typed code or by the link in the email, creates a
// real session, and this app opens for any session. Without this flag the user
// would be let in with the password they could not remember still in place, and
// be locked out again on the next device. While it is set, App.tsx shows
// SetPasswordScreen instead of the app. (StudyDesk: lib/passwordRecovery.js.)
//
// Two records (NCC#525). sessionStorage covers the steps before there is a
// session. Once there is one, localStorage keeps whose reset is open, so an app
// the system closed half way asks again instead of opening signed in; it stays
// until the password is set or the user signs out. A user id, never the
// password or the code.
import { supabase } from './supabase';

const KEY = 'nexus-password-recovery';
const OPEN_KEY = 'nexus-password-reset-open';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** The account whose reset is open on this device. */
function openFor(): string | null {
  try {
    return localStorage.getItem(OPEN_KEY);
  } catch {
    return null;
  }
}

function keep(userId: string | null): void {
  try {
    if (userId) localStorage.setItem(OPEN_KEY, userId);
    else localStorage.removeItem(OPEN_KEY);
  } catch {
    /* sessionStorage and `pending` still carry this run */
  }
}

let pending = read() || openFor() !== null;

function set(next: boolean): void {
  if (next === pending) return;
  pending = next;
  try {
    if (next) sessionStorage.setItem(KEY, '1');
    else sessionStorage.removeItem(KEY);
  } catch {
    /* `pending` still carries the flow through this page */
  }
  listeners.forEach((l) => l());
}

export const isRecoveryPending = () => pending;
/** A new reset. `userId` when the user is already signed in (Settings). */
export const beginRecovery = (userId?: string) => {
  keep(userId ?? null);
  set(true);
};
export const endRecovery = () => {
  keep(null);
  set(false);
};

/** For useSyncExternalStore. */
export function subscribeRecovery(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// At module scope, before useSessionStore's own listener: auth-js reports a redeemed
// recovery link as PASSWORD_RECOVERY, and the flag must be up before the store
// shows that session to App. A sign-out ends the flow.
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') {
    endRecovery();
    return;
  }
  if (event === 'PASSWORD_RECOVERY') set(true);
  const userId = session?.user?.id;
  if (!pending || !userId) return;
  // Another account signed in: the open reset was not theirs.
  const open = openFor();
  if (open && open !== userId && event !== 'PASSWORD_RECOVERY') endRecovery();
  else keep(userId);
});

// Web: another tab set the password (NCC#525). This one is told only
// USER_UPDATED, which other profile changes send too, so it goes by the record.
globalThis.window?.addEventListener?.('storage', (e: StorageEvent) => {
  if (e.key === OPEN_KEY && e.newValue === null) endRecovery();
});
