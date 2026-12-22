import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound, Lock, LogIn, LogOut } from 'lucide-react';
import ChangeEmail from '../../components/ChangeEmail';
import { Sheet } from '../../components/kit/Overlay';
import { usesGoogleSignIn, usesPasswordSignIn } from '../../lib/authProviders';
import { useAuthStore } from '../../store/useAuthStore';
import { useSessionStore, userDisplayName } from '../../store/useSessionStore';
import { APP_LOCK_APPLIES } from '../../lib/isDesktop';
import { listPending } from '../../db/syncQueue';
import { clearAllLocalData } from '../../db/database';
import { biometricCapability } from '../../utils/biometric';
import { supabase, OAUTH_REDIRECT_URL } from '../../lib/supabase';
import { desktop } from '../../lib/desktop';
import { beginRecovery } from '../../lib/passwordRecovery';
import { translateAuthError } from '../../lib/authErrors';
import { TextField } from '../../components/kit/Fields';
import { OTP_MAX, OTP_MIN } from '../auth/otp';
import { withCaptcha } from '../../lib/captcha';
import { Group, PickerRow, Row, StatusRow, SwitchRow } from './rows';
import { leaveGuestMode } from './status';
import '../../i18n/lazy/pin'; // settings.changePin* (loaded with this screen)
import '../../i18n/lazy/signin'; // si.* for the reset code

// v1.21.1 (NCC#259) — Change PIN, loaded when opened.
const ChangePinDialog = lazy(() => import('../../components/ChangePinDialog'));

// Auto-lock intervals. The "Never" option was removed deliberately — leaving
// a phone permanently unlocked defeats the purpose of the PIN/biometric gate.
// 60-min cap is the longest sane idle window for an app holding financial,
// academic, and health data.
const AUTO_LOCK_OPTIONS = [1, 5, 15, 30, 60];

// Settings > Account & security (v1.24, NCC#423). Sign out is the last row
// of Account and Lock now the last of Security, both in ink.
export default function AccountPage() {
  const { t } = useTranslation();
  const user = useSessionStore((s) => s.user);
  const signOut = useSessionStore((s) => s.signOut);
  const biometricEnabled = useAuthStore((s) => s.biometricEnabled);
  const setBiometric = useAuthStore((s) => s.setBiometric);
  const autoLock = useAuthStore((s) => s.autoLockMinutes);
  const setAutoLock = useAuthStore((s) => s.setAutoLock);
  const lock = useAuthStore((s) => s.lock);
  const hasPin = useAuthStore((s) => s.hasPin);
  const [changePinOpen, setChangePinOpen] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioReason, setBioReason] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  // The code from the reset email is typed here (limecore#147).
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signOutBusy, setSignOutBusy] = useState(false);
  // v1.18.1 (NCC#140): what the sign-out choice decides about. This user's
  // unsynced edits stay on the device under "Keep local data" (and go up at
  // their next sign-in here); a wipe deletes them.
  const [unsentCount, setUnsentCount] = useState(0);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  useEffect(() => {
    void biometricCapability().then((c) => {
      setBioAvailable(c.available);
      setBioReason(c.reason);
    });
  }, []);

  useEffect(() => {
    if (!signOutOpen) return;
    let cancelled = false;
    void listPending()
      .then((items) => {
        if (!cancelled) setUnsentCount(items.filter((q) => q.owner === user?.id).length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [signOutOpen, user?.id]);

  // Two sign-out modes. Keeping local data is faster on next sign-in (no
  // re-pull); wiping is the right choice on shared/borrowed devices.
  const doSignOut = async (wipe: boolean) => {
    setSignOutBusy(true);
    setSignOutError(null);
    try {
      await signOut();
      if (wipe) {
        await clearAllLocalData();
        localStorage.clear();
      }
      location.reload();
    } catch (e) {
      // v1.18.1 (NCC#140): said, not swallowed. The dialog stays open.
      setSignOutError((e as Error)?.message || String(e));
    } finally {
      setSignOutBusy(false);
    }
  };

  const onChangePassword = async () => {
    if (!user?.email) return;
    setPwMsg(null);
    // As on the sign-in screen: the link comes back to the app, except on
    // desktop, where only the code works.
    const redirectTo = desktop ? undefined : OAUTH_REDIRECT_URL;
    try {
      const { error } = await withCaptcha((captchaToken) => supabase.auth.resetPasswordForEmail(user.email!, { redirectTo, captchaToken }));
      setPwMsg(error ? t('settings.pwResetFail', { msg: error.message }) : t('settings.pwResetSent'));
      if (!error) setCodeSent(true);
    } catch {
      setPwMsg(t('si.errReset'));
    }
  };

  const onVerifyCode = async (e: FormEvent) => {
    e.preventDefault();
    const token = code.replace(/\D/g, '');
    if (token.length < OTP_MIN) { setCodeError(t('auth.errOtpLength')); return; }
    setCodeError('');
    setVerifying(true);
    const { error } = await supabase.auth.verifyOtp({ email: user!.email!, token, type: 'recovery' })
      .catch((e2: Error) => ({ error: e2 }));
    setVerifying(false);
    if (error) { setCodeError(translateAuthError(error, t) ?? t('auth.errOtp')); return; }
    // App.tsx now shows SetPasswordScreen. Raised after the check, not before
    // as at sign-in: this user already has a session, so a wrong code would
    // flash that screen.
    beginRecovery();
  };

  return (
    <>
      <Group label={t('settings.account')}>
        {user ? (
          <>
            <Row title={t('settings.name')} value={userDisplayName(user) || '—'} />
            <Row title={t('settings.email')} value={<span className="set-email">{user.email ?? '—'}</span>} mono />
            {/* NCC#421: a Google account has no password here to reset. */}
            {usesGoogleSignIn(user) && !usesPasswordSignIn(user) && <Row title={t('setx.password')} value={t('setx.pwGoogle')} />}
            {usesPasswordSignIn(user) && (
              <Row title={t('setx.password')} sub={t('settings.sendPwReset')} onClick={() => void onChangePassword()} nav disabled={!user.email} />
            )}
            {pwMsg && (
              <p className="set-msg" role="status">
                {pwMsg}
              </p>
            )}
            {codeSent && (
              <form className="set-pad flex flex-col gap-2" onSubmit={onVerifyCode} noValidate>
                <TextField label={t('si.codeLabel')} value={code} error={codeError} inputMode="numeric" autoComplete="one-time-code" maxLength={OTP_MAX} dir="ltr"
                  onChange={(v) => { setCode(v); setCodeError(''); }} />
                <button type="submit" className="kit-btn" disabled={verifying}>{t('si.continue')}</button>
              </form>
            )}
            {/* v1.17 (limecore#10): email/password accounts only. */}
            {usesPasswordSignIn(user) && (
              <div className="set-pad">
                <ChangeEmail user={user} />
              </div>
            )}
            <Row
              icon={<LogOut size={22} />}
              title={t('settings.signOut')}
              tone="ink"
              onClick={() => (setSignOutError(null), setUnsentCount(0), setSignOutOpen(true))}
            />
          </>
        ) : (
          <>
            {/* Guest mode. Signing in keeps local Dexie data; the AdoptionPrompt
                on Login → app re-entry handles the keep-or-discard choice. */}
            <Row title={t('settings.status')} value={t('settings.guestStatus')} />
            <Row icon={<LogIn size={22} />} title={t('settings.signIn')} tone="ink" onClick={() => void leaveGuestMode()} />
          </>
        )}
      </Group>

      {/* The app lock is a phone control and is not part of the desktop
          build — see `App.tsx` for why. Hidden rather than disabled: a
          greyed-out PIN row invites "why can't I turn this on", and there is
          no answer that helps. */}
      {APP_LOCK_APPLIES && (
        <Group label={t('settings.security')}>
          <SwitchRow
            title={t('settings.biometricUnlock')}
            sub={bioAvailable ? t('settings.biometricSub') : bioReason || t('settings.biometricUnavail')}
            checked={biometricEnabled && bioAvailable}
            onChange={setBiometric}
            disabled={!bioAvailable}
          />
          <PickerRow
            title={t('settings.autoLock')}
            sheetTitle={t('setx.autoLockPick')}
            value={String(autoLock)}
            options={AUTO_LOCK_OPTIONS.map((m) => ({ value: String(m), label: t('settings.minShort', { n: m }) }))}
            onChange={(v) => setAutoLock(Number(v))}
          />
          <StatusRow title={t('settings.pinFallback')} tone="ok" value={t('setx.alwaysOn')} />
          <StatusRow
            title={t('settings.encryption')}
            tone="ok"
            value={t('setx.on')}
            info={{ title: t('settings.encryption'), body: t('settings.encryptionSub') }}
          />
          {/* v1.21.1 (NCC#259) — LockScreen asks for the current PIN (or
              biometric), then the new one twice. */}
          {hasPin && <Row icon={<KeyRound size={22} />} title={t('settings.changePin')} onClick={() => setChangePinOpen(true)} nav />}
          <Row icon={<Lock size={22} />} title={t('settings.lockNow')} tone="ink" onClick={lock} />
        </Group>
      )}
      {changePinOpen && (
        <Suspense fallback={null}>
          <ChangePinDialog onClose={() => setChangePinOpen(false)} />
        </Suspense>
      )}

      {signOutOpen && (
        <Sheet title={t('settings.signOutTitle')} onClose={() => !signOutBusy && setSignOutOpen(false)}
          actions={
            <button type="button" className="kit-btn" data-autofocus disabled={signOutBusy} onClick={() => setSignOutOpen(false)}>
              {t('common.cancel')}
            </button>
          }
        >
          <p className="kit-helper">{t('settings.signOutBlurb')}</p>
          {unsentCount > 0 && <p className="kit-helper text-warning">{t('settings.signOutUnsynced', { count: unsentCount })}</p>}
          {signOutError && (
            <p className="kit-helper text-danger-ink" role="alert">
              {t('settings.signOutFailed', { msg: signOutError })}
            </p>
          )}
          <div className="set-choice">
            <button type="button" className="kit-btn kit-btn--primary" disabled={signOutBusy} onClick={() => void doSignOut(false)}>
              {signOutBusy ? t('settings.working') : t('settings.keepLocal')}
            </button>
            <p className="kit-helper">{t('settings.keepLocalSub')}</p>
          </div>
          <div className="set-choice">
            <button type="button" className="kit-btn" disabled={signOutBusy} onClick={() => void doSignOut(true)}>
              {t('settings.wipeLocal')}
            </button>
            <p className="kit-helper">{t('settings.wipeLocalSub')}</p>
          </div>
        </Sheet>
      )}
    </>
  );
}
