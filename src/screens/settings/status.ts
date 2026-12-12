// v1.24 (NCC#423) — Settings helpers shared by the top-level list and the
// subpages (kept out of the component files for fast refresh).

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatLocale } from '../../utils/formatters';
import { setGuestMode } from '../../lib/guestMode';
import { useSessionStore } from '../../store/useSessionStore';
import { useSyncStore } from '../../store/useSyncStore';
import type { Tone } from './rows';

/** Guest → Login: clears the flag; App.tsx's gate re-routes to Login. */
export async function leaveGuestMode() {
  await setGuestMode(false);
  window.dispatchEvent(new CustomEvent('nexus:guest-mode-changed'));
}

function agoText(at: number | string, now: number): string | null {
  const mins = Math.round((now - new Date(at).getTime()) / 60000);
  if (!Number.isFinite(mins) || mins < 1) return null;
  const rtf = new Intl.RelativeTimeFormat(formatLocale(), { numeric: 'auto', style: 'short' });
  if (mins < 60) return rtf.format(-mins, 'minute');
  if (mins < 60 * 24) return rtf.format(-Math.round(mins / 60), 'hour');
  return rtf.format(-Math.round(mins / 1440), 'day');
}

/** One status for the Sync row and its page: the word names it, the dot repeats it. */
export function useSyncSummary(): { tone: Tone; text: string } {
  const { t } = useTranslation();
  const user = useSessionStore((s) => s.user);
  const isOnline = useSyncStore((s) => s.isOnline);
  const pending = useSyncStore((s) => s.pendingCount);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  const syncing = useSyncStore((s) => s.syncing);
  const lastError = useSyncStore((s) => s.lastError);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  if (!user) return { tone: 'muted', text: t('setx.localOnly') };
  if (!isOnline) return { tone: 'warn', text: pending ? t('setx.offlineWaiting', { count: pending }) : t('settings.offline') };
  if (syncing) return { tone: 'muted', text: t('settings.syncing') };
  if (lastError) return { tone: 'danger', text: t('setx.syncProblem') };
  if (pending) return { tone: 'warn', text: t('setx.waiting', { count: pending }) };
  if (!lastSyncedAt) return { tone: 'muted', text: t('setx.checking') };
  const ago = agoText(lastSyncedAt, now);
  return { tone: 'ok', text: ago ? t('setx.syncedAgo', { ago }) : t('setx.allSynced') };
}

