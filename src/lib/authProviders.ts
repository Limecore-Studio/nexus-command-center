import type { User } from '@supabase/supabase-js';

/** The sign-in providers on an account. Newer sessions list every linked
 *  provider in `providers`; older ones carry only `provider`. */
export function signInProviders(user: Pick<User, 'app_metadata'>): string[] {
  const list = user.app_metadata?.providers as string[] | undefined;
  if (Array.isArray(list)) return list;
  const one = user.app_metadata?.provider as string | undefined;
  return one ? [one] : [];
}

/** True when the account signs in with an email and password, so a password
 *  reset or an email change means something. Google accounts (and anonymous
 *  ones) have no password here (limecore#10, NCC#421). */
export function usesPasswordSignIn(user: Pick<User, 'app_metadata' | 'is_anonymous'>): boolean {
  return !user.is_anonymous && signInProviders(user).includes('email');
}

/** True for an account that signs in with Google. */
export function usesGoogleSignIn(user: Pick<User, 'app_metadata' | 'is_anonymous'>): boolean {
  return !user.is_anonymous && signInProviders(user).includes('google');
}
