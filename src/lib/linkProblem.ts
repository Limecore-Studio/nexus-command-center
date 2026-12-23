// NCC#525 — web: an email link that did not sign anyone in. Supabase reports an
// expired or used link with `error_code` in the address; a link opened in a
// browser that did not ask for it keeps its `code`, which nothing redeems.
// Only those two facts are read, never `error_description`: anyone can write an
// address.

import { supabase } from './supabase';

const PARAMS = ['code', 'error', 'error_code', 'error_description'];

export function isLinkProblem(href: string): boolean {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.replace(/^#\/?/, ''));
  const errorCode = url.searchParams.get('error_code') ?? hash.get('error_code');
  if (errorCode) return errorCode === 'otp_expired';
  return url.searchParams.has('code');
}

// Read as the app starts, before the router rewrites the hash.
let opened = false;
try {
  opened = isLinkProblem(window.location.href);
} catch {
  /* no window (tests) */
}

// A link that did sign in is no problem, including after a later sign-out.
supabase.auth.onAuthStateChange((_event, session) => {
  if (session) opened = false;
});

/** For the sign-in screen: the link the app was opened with failed. */
export const hasLinkProblem = () => opened;

/** It has been shown: once is enough, also after a reload. */
export function linkProblemShown(): void {
  if (!opened) return;
  opened = false;
  const url = new URL(window.location.href);
  PARAMS.forEach((p) => url.searchParams.delete(p));
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}
