import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../components/ConfirmDialog';
import { useSessionStore } from '../../store/useSessionStore';
import { clearAllLocalData } from '../../db/database';
import { downloadExport, deleteAccount, canReauthWithPassword, ReauthFailedError } from '../../lib/dataRights';
import { translateAuthError } from '../../lib/authErrors';
import { Section } from './parts';

// Settings > Your data (GDPR Art. 17 / 20). Split out of Settings.tsx with
// its state (limecore#12).
export default function YourDataSection() {
  const confirm = useConfirm();
  const { t } = useTranslation();
  const user = useSessionStore((s) => s.user);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dataMsg, setDataMsg] = useState<string | null>(null);
  // v1.23 (limecore#136): the password step, shown after the two confirmations
  // for accounts that have a password.
  const [reauth, setReauth] = useState(false);
  const [password, setPassword] = useState('');

  // ── GDPR Art. 20 — portability ────────────────────────────────────────────
  const onExport = async () => {
    setDataMsg(null);
    setExporting(true);
    try {
      const name = await downloadExport(user ? { id: user.id, email: user.email } : null);
      // v1.21.1 (limecore#103): "Saved" only once the file is written; a
      // cancelled picker says nothing.
      if (name) setDataMsg(t('settings.exportDone', { name }));
    } catch (e) {
      setDataMsg(t('settings.exportFailed', { msg: (e as Error).message }));
    } finally {
      setExporting(false);
    }
  };

  // ── GDPR Art. 17 — erasure ────────────────────────────────────────────────
  // Two confirmations, because this is irreversible and one account spans all
  // three apps — so this erases LimeLog and StudyDesk data too, which the
  // second confirmation says explicitly.
  //
  // v1.23 (limecore#136): then a fresh proof of identity. A password account
  // types its password and the account goes at once. Without one (Google-only,
  // or "in 7 days instead"), the server queues the deletion for 7 days and
  // emails a cancel link, so a stolen session alone can't erase an account.
  const onDeleteAccount = async () => {
    if (!(await confirm({ message: t('settings.deleteAccountConfirm1') }))) return;
    if (!(await confirm({ message: t('settings.deleteAccountConfirm2') }))) return;
    setDataMsg(null);
    if (user && canReauthWithPassword(user)) {
      setPassword('');
      setReauth(true);
      return;
    }
    if (user && !(await confirm({ message: t('settings.deleteLaterConfirm') }))) return;
    await runDelete();
  };

  const onDeleteLater = async () => {
    if (!(await confirm({ message: t('settings.deleteLaterConfirm') }))) return;
    await runDelete();
  };

  const runDelete = async (pw?: string) => {
    setDataMsg(null);
    setDeleting(true);
    try {
      const result = await deleteAccount({
        password: pw,
        clearLocal: async () => {
          await clearAllLocalData();
          localStorage.clear();
        },
      });
      // v1.21.1 (limecore#102): each outcome says what actually happened.
      if (result.deleted === 'nothing') {
        setDataMsg(t('settings.deleteNeedsSignIn'));
        setDeleting(false);
        return;
      }
      if (result.deleted === 'local') {
        await confirm({ message: t('settings.deleteGuestDone'), confirmLabel: t('settings.deleteOk'), destructive: false, alert: true });
      }
      if (result.deleted === 'scheduled') {
        await confirm({ message: t('settings.deleteScheduledDone'), confirmLabel: t('settings.deleteOk'), destructive: false, alert: true });
      }
      location.reload();
    } catch (e) {
      if (e instanceof ReauthFailedError) {
        // Nothing was sent or wiped; let them try again or take the 7-day route.
        setDataMsg(translateAuthError(e.cause as Error, t) ?? t('settings.deleteWrongPassword'));
      } else {
        setDataMsg(t('settings.deleteAccountFailed', { msg: (e as Error).message }));
        setReauth(false);
      }
      setDeleting(false);
    }
  };

  return (
    <Section title={t('settings.yourData')}>
      <div className="text-[0.625rem] text-text-muted px-1 pb-2 leading-relaxed">
        {t('settings.yourDataNote')}
      </div>
      <button className="btn-ghost w-full" onClick={onExport} disabled={exporting}>
        {exporting ? t('settings.exporting') : t('settings.exportData')}
      </button>
      <button
        className="btn-ghost w-full mt-2 text-danger border-danger/40"
        onClick={onDeleteAccount}
        disabled={deleting || reauth}
      >
        {deleting ? t('settings.deletingAccount') : t('settings.deleteAccount')}
      </button>
      {reauth && (
        <form
          className="mt-2 p-3 rounded-sm border border-danger/40 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (password && !deleting) void runDelete(password);
          }}
        >
          <div className="text-xs font-heading font-semibold">{t('settings.deleteReauthTitle')}</div>
          <div className="text-[0.625rem] text-text-muted leading-relaxed">
            {t('settings.deleteReauthBody', { email: user?.email ?? '' })}
          </div>
          <input
            className="input w-full"
            type="password"
            autoComplete="current-password"
            aria-label={t('settings.deletePasswordLabel')}
            placeholder={t('settings.deletePasswordLabel')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={deleting}
            autoFocus
          />
          <div className="flex gap-2">
            <button type="submit" className="flex-1 px-4 py-2 text-sm rounded-md font-medium bg-danger text-white disabled:opacity-40" disabled={!password || deleting}>
              {deleting ? t('settings.deletingAccount') : t('settings.deleteNow')}
            </button>
            <button type="button" className="btn-ghost flex-1" disabled={deleting} onClick={() => { setReauth(false); setDataMsg(null); }}>
              {t('common.cancel')}
            </button>
          </div>
          <button
            type="button"
            className="text-[0.6875rem] text-text-muted active:text-text underline-offset-2 hover:underline"
            disabled={deleting}
            onClick={() => void onDeleteLater()}
          >
            {t('settings.deleteLater')}
          </button>
        </form>
      )}
      <div className="text-[0.625rem] text-text-muted px-1 pt-2 leading-relaxed">
        {t('settings.deleteAccountNote')}
      </div>
      {dataMsg && <div className="text-[0.625rem] text-warning mt-1 px-1">{dataMsg}</div>}
    </Section>
  );
}
