// v1.23 (limecore#136): a scheduled account deletion, and cancelling it.
//
// delete-account no longer erases at once. It records one row per user in
// `pending_deletions` (user_id, requested_at, erase_after) and a daily job
// erases the account once `erase_after` has passed. RLS lets a user SELECT and
// DELETE only their own row; only the function writes it. Deleting the row is
// the cancel: the job re-reads each row at run time and skips users whose row
// is gone.
//
// The table arrives with a server migration that may land after this build
// ships, so a missing table, a network failure or any other error reads as
// "nothing pending". That fails towards silence, never towards a false alarm.

import { supabase } from './supabase';

export interface PendingDeletion {
  /** ISO time after which the account is erased. */
  eraseAfter: string;
}

export async function fetchPendingDeletion(userId: string): Promise<PendingDeletion | null> {
  try {
    const { data, error } = await supabase
      .from('pending_deletions')
      .select('erase_after')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) return null;
    const eraseAfter = (data as { erase_after?: unknown }).erase_after;
    if (typeof eraseAfter !== 'string' || Number.isNaN(Date.parse(eraseAfter))) return null;
    return { eraseAfter };
  } catch {
    return null;
  }
}

/**
 * Cancels this user's scheduled deletion. Resolves once the row is gone, and
 * throws if the delete failed or the row is still there afterwards (a DELETE
 * that RLS filters out reports no error, so the re-read is what proves it).
 */
export async function cancelPendingDeletion(userId: string): Promise<void> {
  const { error } = await supabase.from('pending_deletions').delete().eq('user_id', userId);
  if (error) throw new Error(error.message || 'Cancel failed');
  const { data, error: readError } = await supabase
    .from('pending_deletions')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw new Error(readError.message || 'Cancel could not be confirmed');
  if (data) throw new Error('The deletion is still scheduled');
}

/** The erase date in the user's language, date only (the job runs daily). */
export function formatEraseDate(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
}
