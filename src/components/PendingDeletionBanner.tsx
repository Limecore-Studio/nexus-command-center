import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSessionStore } from '../store/useSessionStore';
import { cancelPendingDeletion, fetchPendingDeletion, formatEraseDate } from '../lib/pendingDeletion';
import { formatLocale } from '../utils/formatters';
import '../i18n/lazy/pendingDeletion';

interface View {
  uid: string | null;
  eraseAfter: string | null;
  error: string | null;
  cancelled: boolean;
}
const EMPTY: View = { uid: null, eraseAfter: null, error: null, cancelled: false };

/**
 * v1.23 (limecore#136): "Your account will be deleted on Y. Cancel deletion."
 *
 * A lazy chunk, loaded only for a signed-in session. It checks on mount (a
 * sign-in or a cold start) and again whenever the app comes back to the
 * foreground, because a request made from another device or app can land
 * while this one sits in the background. Signing in alone never cancels: only
 * the button does.
 *
 * Floats at the top like OfflineBanner, in the danger tone, because the
 * consequence is the whole account in all three apps.
 */
export default function PendingDeletionBanner() {
  const { t } = useTranslation();
  const userId = useSessionStore((s) => s.session?.user?.id ?? null);
  // Everything shown belongs to one account (`uid`). After an account switch
  // the previous account's state is simply not this user's, so nothing stale
  // is shown while the new check runs.
  const [view, setView] = useState<View>(EMPTY);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mine = view.uid === userId ? view : EMPTY;
  const { eraseAfter, error, cancelled } = mine;

  const check = useCallback(async () => {
    if (!userId || busyRef.current) return;
    const pending = await fetchPendingDeletion(userId);
    if (busyRef.current) return;
    setView((v) => ({ ...(v.uid === userId ? v : EMPTY), uid: userId, eraseAfter: pending?.eraseAfter ?? null }));
  }, [userId]);

  useEffect(() => {
    void check();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [check]);

  // The "cancelled" note clears itself.
  useEffect(() => {
    if (!cancelled) return;
    const id = setTimeout(() => setView((v) => ({ ...v, cancelled: false })), 6000);
    return () => clearTimeout(id);
  }, [cancelled]);

  const onCancel = async () => {
    if (!userId || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setView({ uid: userId, eraseAfter, error: null, cancelled: false });
    try {
      await cancelPendingDeletion(userId);
      setView({ uid: userId, eraseAfter: null, error: null, cancelled: true });
    } catch (e) {
      setView({ uid: userId, eraseAfter, error: t('pendingDeletion.cancelFailed', { msg: (e as Error).message }), cancelled: false });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  if (cancelled) {
    return (
      <div className="fixed inset-x-0 top-0 z-[900] px-3 pt-2 safe-top pointer-events-none">
        <div role="status" className="max-w-md mx-auto panel border-success/40 text-xs py-2 px-4 text-center animate-fade-in-up pointer-events-auto">
          {t('pendingDeletion.cancelled')}
        </div>
      </div>
    );
  }
  if (!eraseAfter) return null;

  return (
    <div className="fixed inset-x-0 top-0 z-[900] px-3 pt-2 safe-top pointer-events-none">
      {/* Opaque panel first, tint inside it: the banner floats over content. */}
      <div role="alert" className="max-w-md mx-auto panel border-danger/50 overflow-hidden animate-fade-in-up pointer-events-auto">
        <div className="bg-danger/[0.08] py-3 px-4">
          <div className="text-xs font-heading font-semibold text-danger">
            {t('pendingDeletion.title', { date: formatEraseDate(eraseAfter, formatLocale()) })}
          </div>
          <div className="text-[0.625rem] text-text-muted leading-relaxed mt-1">{t('pendingDeletion.body')}</div>
          {error && <div className="text-[0.625rem] text-danger mt-1">{error}</div>}
          <button
            type="button"
            className="mt-2 w-full px-4 py-2 text-sm rounded-md font-medium bg-danger text-white disabled:opacity-40"
            onClick={() => void onCancel()}
            disabled={busy}
          >
            {busy ? t('pendingDeletion.cancelling') : t('pendingDeletion.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}
