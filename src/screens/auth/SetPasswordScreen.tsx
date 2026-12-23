// limecore#147 — the new password, at the end of a reset. App.tsx shows this in
// place of the app while lib/passwordRecovery.ts says a reset is unfinished.
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { clearStoredSession, supabase } from '../../lib/supabase';
import { translateAuthError } from '../../lib/authErrors';
import { endRecovery } from '../../lib/passwordRecovery';
import { meetsPasswordRule } from '../../lib/passwordPolicy';
import { useSessionStore } from '../../store/useSessionStore';
import { PasswordChecklist } from '../../components/PasswordChecklist';
import { Field, Head, LinkBtn, Msg, SignInPage, Submit } from './SignInUI';
import { focusProblem } from './signInForm';

export function SetPasswordScreen() {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [pwFlag, setPwFlag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'' | 'form' | 'out'>('');
  const [refused, setRefused] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const email = useSessionStore((s) => s.user?.email) ?? '';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!meetsPasswordRule(password)) { setPwFlag(true); focusProblem(form.current); return; }
    setBusy('form');
    const { error: err } = await supabase.auth.updateUser({ password }).catch((e2: Error) => ({ error: e2 }));
    if (err) {
      setError(translateAuthError(err, t) ?? t('si.errSetPw'));
      setBusy('');
      // A refusal of this password (not a dropped connection) marks the field.
      const code = (err as { code?: string }).code;
      if (code === 'weak_password' || code === 'same_password') {
        setRefused(true);
        focusProblem(form.current);
      }
      return;
    }
    // Only now is this an ordinary session; App.tsx opens the app.
    endRecovery();
  }

  // The way out for someone who changes their mind: back to the sign-in screen,
  // this device only. Not the session store's signOut, which also drops queued edits
  // and cancels reminders; nobody asked for either here.
  async function onSignOut() {
    setBusy('out');
    const { error: err } = await supabase.auth.signOut({ scope: 'local' }).catch((e2: Error) => ({ error: e2 }));
    if (err) {
      // Offline, auth-js keeps the session: remove it and start afresh, or the
      // app would open with the old password still in place.
      await clearStoredSession();
      endRecovery();
      location.reload();
      return;
    }
    endRecovery();
  }

  return (
    <SignInPage screen="newpassword">
      <Head title={t('si.newPwTitle')}>
        {t('si.newPwLine')}
        {email && <bdi className="si-addr block">{email}</bdi>}
      </Head>
      <form className="si-form" ref={form} onSubmit={onSubmit} noValidate>
        <div className="si-group">
          {/* So a password manager saves the new password under this account. */}
          <input type="text" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
          <Field label={t('si.newPw')} type="password" name="password" autoComplete="new-password" autoFocus disabled={busy === 'form'} value={password}
            onChange={(v) => { setPassword(v); setError(null); setRefused(false); }} rules="setpw-rules" aria-invalid={refused || (pwFlag && !meetsPasswordRule(password)) ? true : undefined} />
          <PasswordChecklist id="setpw-rules" password={password} flagMissing={pwFlag} />
        </div>
        <div className="si-group">
          {error && <Msg kind="error">{error}</Msg>}
          <Submit label={t('si.savePw')} busy={busy === 'form'} disabled={!!busy} />
          <LinkBtn onClick={() => void onSignOut()} disabled={!!busy}>{t('si.signOutInstead')}</LinkBtn>
        </div>
      </form>
    </SignInPage>
  );
}
