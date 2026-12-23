// The signed-out screens: welcome, sign in with email, and the password reset
// (limecore#147). Creating an account is Signup.tsx. The order of the ways in
// is the suite's:
//
//   1. Continue with Google — NCC is the SSO source for the suite (LimeLog and
//      StudyDesk inherit from it via SessionContentProvider), so this is the
//      lead affordance.
//   2. Continue with email  — Create account on a first run, else Sign in.
//   3. Continue as guest    — bypass auth entirely. Sets a Preferences flag
//      so the next launch goes straight to the app. User can still sign in
//      later from Settings to enable Supabase sync.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { supabase, OAUTH_REDIRECT_URL, OAUTH_FAILED_EVENT } from '../../lib/supabase';
import { desktop, DESKTOP_REDIRECT_URL } from '../../lib/desktop';
import { setGuestMode } from '../../lib/guestMode';
import { isOnboarded } from '../../lib/onboarding';
import { translateAuthError } from '../../lib/authErrors';
import { withCaptcha } from '../../lib/captcha';
import { beginRecovery, endRecovery } from '../../lib/passwordRecovery';
import { hasLinkProblem, linkProblemShown } from '../../lib/linkProblem';
import { AgeNote, Field, GuestRow, Head, LinkBtn, Msg, SignInPage, Submit, Swap, Way, WithEmail } from './SignInUI';
import { focusProblem, looksLikeEmail } from './signInForm';
import { OTP_MAX, OTP_MIN, useResendCountdown } from './otp';

type Screen = 'welcome' | 'signin' | 'reset' | 'resetcode';
type Problems = Partial<Record<'email' | 'password' | 'code', string>>;

export default function Login() {
  const { t, i18n } = useTranslation();
  // v1.8 / ACT-3 — the gate used to greet everyone with "Sign in", which reads
  // as "welcome back" to someone who has never opened the app. `isOnboarded()`
  // is set at the end of onboarding, which lives *behind* this gate, so at gate
  // time an unset flag is a sound "this device has never completed first run".
  // Read once on mount: the flag can't change while the gate is on screen, and
  // re-reading would let the copy shift under the user mid-session.
  const [firstRun] = useState(() => !isOnboarded());
  const navigate = useNavigate();
  const from = useLocation().state as { email?: string; screen?: Screen } | null;
  const [screen, setScreen] = useState<Screen>(from?.screen ?? 'welcome');
  const [email, setEmail] = useState(from?.email ?? '');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendIn, startResend] = useResendCountdown();
  const [bad, setBad] = useState<Problems>({});
  // The server refused the password: the field stays marked until it changes.
  const [wrong, setWrong] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What is running; its own button shows it, the others wait.
  const [busy, setBusy] = useState<'' | 'google' | 'form' | 'resend'>('');
  // v1.12.1 — a non-error status line. Desktop sign-in now completes in the
  // system browser, and a window that visibly does nothing after the click is
  // indistinguishable from one that failed.
  const [notice, setNotice] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const resetting = screen === 'reset' || screen === 'resetcode';
  // v1.22 (NCC#263): a Google sign-in that came back without a session. The
  // link in a reset email comes back the same way (limecore#147).
  useEffect(() => {
    const onFailed = () => {
      setNotice(null);
      setBusy('');
      setError(t(resetting ? 'si.errLink' : 'auth.errGoogleFinish'));
    };
    window.addEventListener(OAUTH_FAILED_EVENT, onFailed);
    return () => window.removeEventListener(OAUTH_FAILED_EVENT, onFailed);
  }, [t, resetting]);

  // NCC#525 (web): an expired or used reset link, or one opened in a browser
  // that did not ask for it, used to land here without a word.
  const [deadLink, setDeadLink] = useState(hasLinkProblem);
  useEffect(linkProblemShown, []);

  const clear = () => { setDeadLink(false); setError(null); setNotice(null); setBad({}); setWrong(false); };
  const go = (next: Screen) => { clear(); setOtpCode(''); setScreen(next); };
  const toSignup = () => navigate('/auth/signup', { replace: true, state: { email } });
  // Every press lands and says what is missing; the button is never disabled
  // for an incomplete form.
  const refuse = (problems: Problems): boolean => {
    if (!Object.keys(problems).length) return false;
    setBad(problems);
    focusProblem(form.current);
    return true;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clear();
    const problems: Problems = {};
    if (!looksLikeEmail(email)) problems.email = t('si.errEmail');
    if (!password) problems.password = t('si.errPassword');
    if (refuse(problems)) return;
    setBusy('form');
    // Signing in with a password: an open reset on this device is over.
    endRecovery();
    // withCaptcha only involves hCaptcha if the server asks for it — see
    // lib/captcha.ts for why this is not a widget on the screen.
    const { error } = await withCaptcha((captchaToken) =>
      supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: { captchaToken },
      }))
      // A captcha that fails or is closed rejects; the button must come back.
      .catch(() => ({ error: {} as { message?: string } }));
    setBusy('');
    if (error) {
      const message = translateAuthError(error, t) ?? t('auth.errNetwork');
      setError(message);
      if (message === t('auth.errInvalidCredentials')) {
        setWrong(true);
        focusProblem(form.current);
      }
    }
    // On success, the session store listener will pick up the new session and
    // App.tsx will re-render away from this screen.
  };

  // ── Forgotten password (limecore#147) ──
  // The email carries a code and a link off one token. On the phone and the web
  // the link comes back through App.tsx; both end on SetPasswordScreen, because
  // the recovery flag (lib/passwordRecovery.ts) is up when the session arrives.
  const onResetRequest = async (e?: FormEvent) => {
    e?.preventDefault();
    const again = screen === 'resetcode';
    if (busy || (again && resendIn > 0)) return;
    clear();
    if (!looksLikeEmail(email)) { refuse({ email: t('si.errEmail') }); return; }
    setBusy(again ? 'resend' : 'form');
    // Desktop sends no redirectTo: its loopback listener only accepts a callback
    // while a sign-in it started is running, so the link would dead-end there.
    // The code works on every build.
    const redirectTo = desktop ? undefined : OAUTH_REDIRECT_URL;
    const { error } = await withCaptcha((captchaToken) =>
      supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo, captchaToken }))
      .catch(() => ({ error: {} as { message?: string } }));
    setBusy('');
    if (error) {
      setError(translateAuthError(error, t) ?? t('si.errReset'));
      if (again) startResend();
      return;
    }
    go('resetcode');
    if (again) setNotice(t('si.codeResent'));
    startResend();
  };

  const onResetVerify = async (e: FormEvent) => {
    e.preventDefault();
    clear();
    const token = otpCode.replace(/\D/g, '');
    if (token.length < OTP_MIN) { refuse({ code: t('auth.errOtpLength') }); return; }
    setBusy('form');
    // Before the call: a verified code IS a sign-in, and App.tsx has replaced
    // this screen by the time the call returns.
    beginRecovery();
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token, type: 'recovery' });
    setBusy('');
    if (error) {
      endRecovery();
      refuse({ code: translateAuthError(error, t) ?? t('auth.errOtp') });
    }
  };

  const onGoogle = async () => {
    clear();
    // Desktop with no loopback listener: every candidate port was taken, so
    // DESKTOP_REDIRECT_URL is null and OAUTH_REDIRECT_URL has fallen back to
    // `nexus://app/` — the exact value this whole change exists to stop being
    // sent to Supabase. Left alone the round trip still *looks* like it works:
    // the browser opens, Google authenticates, Supabase rejects the redirect,
    // and the user lands on limecore.dev/confirmed with no session and no
    // error, while this screen sits on a notice waiting for a callback that
    // can never arrive. Refuse it up front and say why. Email sign-in needs no
    // redirect and is unaffected.
    if (desktop && !DESKTOP_REDIRECT_URL) {
      setError(t('auth.errDesktopNoListener'));
      return;
    }
    setBusy('google');
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: OAUTH_REDIRECT_URL,
          skipBrowserRedirect: true, // we control the browser ourselves
        },
      });
      if (error || !data?.url) {
        setError(translateAuthError(error, t) ?? t('auth.errGoogleStart'));
        setBusy('');
        return;
      }
      if (Capacitor.isNativePlatform()) {
        await Browser.open({ url: data.url, presentationStyle: 'fullscreen' });
        // The deep-link listener in App.tsx will exchangeCodeForSession when
        // Google redirects back to our scheme.
      } else if (desktop?.beginOAuth) {
        // v1.12.1 — NEVER navigate the desktop window. It has no back button,
        // no address bar and no menu, so sending it to a provider is a one-way
        // trip: the redirect chain ended on limecore.dev/confirmed and the app
        // was gone. The system browser owns this leg; the loopback listener in
        // electron/main.cjs brings the code back and the handler in App.tsx
        // redeems it, where the PKCE verifier lives.
        const opened = await desktop.beginOAuth(data.url, {
          lang: i18n.language,
          okTitle: t('si.deskOk'),
          okBody: t('si.deskOkBody'),
          failTitle: t('si.deskFail'),
          failBody: t('si.deskFailBody'),
        });
        if (!opened) {
          setError(t('auth.errGoogleStart'));
          setBusy('');
          return;
        }
        setNotice(t('auth.desktopBrowser'));
      } else {
        // Web fallback — just navigate the current tab.
        window.location.href = data.url;
      }
    } catch (e) {
      setError(translateAuthError(e as Error, t));
    } finally {
      setBusy('');
    }
  };

  const onGuest = async () => {
    // Mark this device as opting out of auth. App.tsx reads the flag and
    // skips the Login gate; the rest of the app runs on local Dexie state.
    // The user can sign in later from Settings (which will clear the flag).
    //
    // v1.1 — UI/UX review #3: write the flag FIRST, then dispatch the
    // change event so the listener observes the updated value on its
    // re-read. The previous order (navigate → dispatch) was a no-op until
    // the dispatch fired; now the gate flip is deterministic. No explicit
    // navigate needed — App.tsx re-renders to Dashboard once the gate
    // condition flips.
    setError(null);
    await setGuestMode(true);
    window.dispatchEvent(new CustomEvent('nexus:guest-mode-changed'));
  };

  const waiting = !!busy;
  const problem = error ?? (deadLink ? t('si.errLink') : null);
  const messages = <>{problem && <Msg kind="error">{problem}</Msg>}{notice && !problem && <Msg kind="info">{notice}</Msg>}</>;
  const field = (name: keyof Problems, set: (v: string) => void) => ({
    disabled: busy === 'form',
    error: bad[name] ?? '',
    onChange: (v: string) => { set(v); setError(null); setBad((b) => ({ ...b, [name]: '' })); },
  });
  const emailField = <Field label={t('auth.emailLabel')} type="email" name="email" autoComplete="email" value={email} {...field('email', (v) => setEmail(v.trim()))} />;

  if (screen === 'signin') {
    return (
      <SignInPage screen={screen} onBack={() => go('welcome')}>
        <Head title={t('si.signinTitle')} />
        <form className="si-form" ref={form} onSubmit={onSubmit} noValidate>
          <div className="si-fields">
            {emailField}
            <div className="si-group si-group--tight">
              <Field label={t('auth.passwordLabel')} type="password" name="password" autoComplete="current-password" value={password}
                {...field('password', (v) => { setPassword(v); setWrong(false); })} aria-invalid={wrong || undefined} />
              <LinkBtn onClick={() => go('reset')} disabled={waiting}>{t('si.forgot')}</LinkBtn>
            </div>
          </div>
          <div className="si-group">
            {messages}
            <Submit label={t('si.signIn')} busyLabel={t('si.signingIn')} busy={busy === 'form'} disabled={waiting} />
            <Swap question={t('si.newHere')} label={t('si.create')} onClick={toSignup} disabled={waiting} />
          </div>
        </form>
      </SignInPage>
    );
  }

  if (screen === 'reset') {
    return (
      <SignInPage screen={screen} onBack={() => go('signin')}>
        <Head title={t('si.resetTitle')}>{t('si.resetLine')}</Head>
        <form className="si-form" ref={form} onSubmit={onResetRequest} noValidate>
          {emailField}
          <div className="si-group">
            {messages}
            <Submit label={t('si.sendCode')} busy={busy === 'form'} disabled={waiting} />
          </div>
        </form>
      </SignInPage>
    );
  }

  if (screen === 'resetcode') {
    return (
      <SignInPage screen={screen} onBack={() => go('reset')}>
        <Head title={t('si.codeTitle')}><WithEmail k="si.resetSent" email={email} /></Head>
        <form className="si-form" ref={form} onSubmit={onResetVerify} noValidate>
          <Field code label={t('si.codeLabel')} helper={desktop ? t('si.codeValid') : `${t('si.codeValid')} ${t('si.resetLink')}`}
            inputMode="numeric" autoComplete="one-time-code" value={otpCode}
            {...field('code', (v) => setOtpCode(v.replace(/\D/g, '').slice(0, OTP_MAX)))} />
          <div className="si-group">
            {messages}
            <Submit label={t('si.continue')} busy={busy === 'form'} disabled={waiting} />
            <LinkBtn onClick={() => void onResetRequest()} disabled={waiting || resendIn > 0}>
              {resendIn > 0 ? t('si.resendIn', { secs: resendIn }) : t('si.resend')}
            </LinkBtn>
          </div>
        </form>
      </SignInPage>
    );
  }

  return (
    <SignInPage screen={screen} welcome returning={!firstRun}>
      <div className="si-ways">
        {messages}
        <Way kind="google" label={t(busy === 'google' ? 'si.googleOpening' : 'auth.google')} onClick={onGoogle} busy={busy === 'google'} disabled={waiting} />
        <Way kind="email" label={t('si.email')} onClick={() => (firstRun ? toSignup() : go('signin'))} disabled={waiting} />
      </div>
      <GuestRow label={t('auth.guest')} line={t('si.guestLine')} onClick={() => void onGuest()} disabled={waiting} />
      <AgeNote />
    </SignInPage>
  );
}
