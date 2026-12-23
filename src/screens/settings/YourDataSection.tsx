import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Eraser, Trash2 } from 'lucide-react';
import { useConfirm } from '../../components/ConfirmDialog';
import { Sheet } from '../../components/kit/Overlay';
import { useSessionStore } from '../../store/useSessionStore';
import { useAuthStore } from '../../store/useAuthStore';
import { APP_LOCK_APPLIES } from '../../lib/isDesktop';
import { authenticateBiometric } from '../../utils/biometric';
import { clearAllLocalData } from '../../db/database';
import { downloadExport, deleteAccount } from '../../lib/dataRights';
import { GUEST_ID } from '../../lib/adoptionGate';
import { readLastUserId } from '../../lib/adoptionChoice';
import { formatEraseDate } from '../../lib/pendingDeletion';
import { formatLocale } from '../../utils/formatters';
import { Group, Row } from './rows';

// Settings > Your data (GDPR Art. 17 / 20). Split out of Settings.tsx with
// its state (limecore#12). Buttons rather than a "write to us" address: a
// right the user has to request is a right most of them never exercise.
// v1.24 (NCC#423): Clear local data moved here from About; the destructive
// rows sit last, and only Delete account is red.
export default function YourDataSection() {
  const confirm = useConfirm();
  const { t } = useTranslation();
  const user = useSessionStore((s) => s.user);
  const hasPin = useAuthStore((s) => s.hasPin);
  const verifyPin = useAuthStore((s) => s.verifyPin);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [dataMsg, setDataMsg] = useState<string | null>(null);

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

  // A guest has no account and no 7 days: deleteAccount (same test) erases
  // this device at once, so the dialog must say that instead.
  const guestOnly = !user && (readLastUserId() ?? GUEST_ID) === GUEST_ID;

  const onClearAll = async () => {
    if (!(await confirm({ message: t('settings.clearAllConfirm'), confirmLabel: t('common.wipe') }))) return;
    // PIN re-entry gate. Without this, briefly-unlocked devices left in
    // someone else's hands could be nuked by a single tap. We require the PIN
    // even though the user has already unlocked the app in this session.
    // `hasPin` can still be true on a desktop install that set one before the
    // lock was removed. Prompting there would demand a PIN the user can no
    // longer see, change, or reset from Settings — turning a forgotten one into
    // a permanent block on the very control that recovers from it.
    if (hasPin && APP_LOCK_APPLIES) {
      const entered = window.prompt(t('settings.pinReentry'));
      if (!entered) return;
      const result = await verifyPin(entered);
      // v1.18.1 (limecore#58): a PIN this device can't read can't be checked.
      // Clearing all data is the way out of that state, so a fingerprint
      // stands in for the PIN here rather than blocking the wipe for good.
      if (result.unreadable) {
        const bio = await authenticateBiometric();
        if (!bio.ok) {
          alert(t('lock.pinUnreadable'));
          return;
        }
      } else if (!result.ok) {
        if (result.locked) {
          alert(t('settings.wipeLocked', { n: result.locked.remainingSeconds }));
        } else {
          alert(t('settings.wrongPin'));
        }
        return;
      }
    }
    await clearAllLocalData();
    // v1.21.1 (NCC#259): the PIN and its counters too. They live in
    // Preferences, which neither line here reached, so the same PIN was still
    // asked for after the reload.
    await (await import('../../lib/clearPin')).clearPin();
    localStorage.clear();
    location.reload();
  };

  // ── GDPR Art. 17 — erasure ────────────────────────────────────────────────
  // One account spans all three apps, so this erases LimeLog and StudyDesk
  // data too. NCC#526 (NCC-12): one page says what goes, with "Export my data
  // first" beside the delete button, and then one question. A guest keeps the
  // single dialog: this device only, at once.
  //
  // v1.23 (limecore#136): the server schedules every request for 7 days and
  // emails the account a notice. Cancelling is the banner shown on the next
  // sign-in (components/PendingDeletionBanner).
  const onDeleteAccount = async () => {
    setAskDelete(false);
    setDataMsg(null);
    setDeleting(true);
    try {
      const result = await deleteAccount({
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
        const message = result.eraseAfter
          ? t('settings.deleteScheduledDone', { date: formatEraseDate(result.eraseAfter, formatLocale()) })
          : t('settings.deleteScheduledDoneNoDate');
        await confirm({ message, confirmLabel: t('settings.deleteOk'), destructive: false, alert: true });
      }
      location.reload();
    } catch (e) {
      setDataMsg(t('settings.deleteAccountFailed', { msg: (e as Error).message }));
      setDeleting(false);
    }
  };

  const askThenDelete = async () => {
    const sure = await confirm({ title: t('setx.deleteTitle'), message: t('setx.deleteBody'), confirmLabel: t('common.delete') });
    if (sure) await onDeleteAccount();
  };

  const exportFirst = () => {
    setAskDelete(false);
    void onExport();
  };

  return (
    <>
      <Group label={t('setx.grpExport')}>
        <Row
          icon={<Download size={22} />}
          title={exporting ? t('settings.exporting') : t('settings.exportData')}
          sub={t('setx.exportSub')}
          onClick={() => void onExport()}
          disabled={exporting}
        />
      </Group>
      {dataMsg && (
        <p className="set-msg" role="status">
          {dataMsg}
        </p>
      )}
      <Group label={t('setx.grpRemove')} foot={t('setx.removeNote')}>
        <Row icon={<Eraser size={22} />} title={t('settings.clearAllData')} sub={t('setx.clearSub')} tone="ink" onClick={() => void onClearAll()} />
        <Row
          icon={<Trash2 size={22} />}
          title={deleting ? t('settings.deletingAccount') : t('settings.deleteAccount')}
          tone="danger"
          onClick={() => setAskDelete(true)}
          disabled={deleting}
        />
      </Group>
      {askDelete && guestOnly && (
        <Sheet
          variant="dialog"
          title={t('settings.clearAllData')}
          onClose={() => setAskDelete(false)}
          actions={
            <div className="set-del-bar">
              <button type="button" className="kit-btn kit-btn--text" onClick={exportFirst}>
                {t('setx.exportFirst')}
              </button>
              <button type="button" className="kit-btn" data-autofocus onClick={() => setAskDelete(false)}>
                {t('common.cancel')}
              </button>
              <button type="button" className="kit-btn kit-btn--danger" onClick={() => void onDeleteAccount()}>
                <Trash2 size={16} aria-hidden="true" />
                {t('settings.clearAllData')}
              </button>
            </div>
          }
        >
          <p className="set-del-body">{t('settings.clearAllConfirm')}</p>
        </Sheet>
      )}
      {askDelete && !guestOnly && (
        <Sheet variant="dialog" title={t('settings.deleteAccount')} onClose={() => setAskDelete(false)}>
          <div className="set-del-page">
            <p className="set-del-body">{t('setx.deleteWhat')}</p>
            <button type="button" className="kit-btn" onClick={exportFirst}>
              {t('setx.exportFirst')}
            </button>
            <button type="button" className="kit-btn kit-btn--danger" onClick={() => void askThenDelete()}>
              <Trash2 size={16} aria-hidden="true" />
              {t('settings.deleteAccount')}
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
