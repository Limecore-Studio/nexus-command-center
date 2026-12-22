// limecore#147 — a password reset that has not set the new password yet.
//
// Proving the mailbox, by typed code or by the link in the email, creates a
// real session, and this app opens for any session. Without this flag the user
// would be let in with the password they could not remember still in place, and
// be locked out again on the next device. While it is set, App.tsx shows
// SetPasswordScreen instead of the app. (StudyDesk: lib/passwordRecovery.js.)
//
// sessionStorage: it survives a reload in the middle of the flow and dies with
// the app, so an abandoned reset cannot block a later launch.
import { supabase } from './supabase';

const KEY = 'nexus-password-recovery';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}
let pending = read();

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
export const beginRecovery = () => set(true);
export const endRecovery = () => set(false);

/** For useSyncExternalStore. */
export function subscribeRecovery(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// At module scope, before useSessionStore's own listener: auth-js reports a redeemed
// recovery link as PASSWORD_RECOVERY, and the flag must be up before the store
// shows that session to App. A sign-out ends the flow.
supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') beginRecovery();
  else if (event === 'SIGNED_OUT') endRecovery();
});
