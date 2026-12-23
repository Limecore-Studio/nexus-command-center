import { useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabase';
import { translateAuthError } from '../../lib/authErrors';
import { withCaptcha } from '../../lib/captcha';
import { meetsPasswordRule } from '../../lib/passwordPolicy';
import { PasswordChecklist } from '../../components/PasswordChecklist';
import { AgeNote, Field, Head, LinkBtn, Msg, SignInPage, Submit, Swap, WithEmail } from './SignInUI';
import { focusProblem, looksLikeEmail } from './signInForm';
import { OTP_MAX, OTP_MIN, useResendCountdown } from './otp';

type Problems = Partial<Record<'name' | 'email' | 'password' | 'code', string | true>>;

export default function Signup() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState((useLocation().state as { email?: string } | null)?.email ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pwFlag, setPwFlag] = useState(false); // limecore#73: a submit failed on the rule
  const [bad, setBad] = useState<Problems>({});
  const [busy, setBusy] = useState<'' | 'form' | 'resend'>('');
  const [sent, setSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const [resendIn, startResend] = useResendCountdown();
  const form = useRef<HTMLFormElement>(null);

  const clear = () => { setError(null); setInfo(null); setBad({}); };
  // Every press lands and says what is missing; the button is never disabled
  // for an incomplete form.
  const refuse = (problems: Problems): boolean => {
    if (!Object.keys(problems).length) return false;
    setBad(problems);
    focusProblem(form.current);
    return true;
  };

  const onVerify = async (e: FormEvent) => {
    e.preventDefault();
    clear();
    const token = otpCode.replace(/\D/g, '');
    // Deliberately a lower bound, not an exact length — see OTP_MIN above. The
    // server is the authority on whether a plausible-looking code is correct.
    if (token.length < OTP_MIN) {
      refuse({ code: t('auth.errOtpLength') });
      return;
    }
    setBusy('form');
    const { error: err } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token,
      type: 'signup',
    });
    setBusy('');
    // On success the auth state change propagates and the app swaps the gate
    // out, so there is nothing to navigate to here.
    if (err) refuse({ code: translateAuthError(err, t) ?? t('auth.errOtp') });
  };

  const onResend = async () => {
    if (resendIn > 0 || busy) return;
    clear();
    setBusy('resend');
    const { error: err } = await withCaptcha((captchaToken) =>
      supabase.auth.resend({ type: 'signup', email: email.trim(), options: { captchaToken } }))
      // A captcha that fails or is closed rejects; the buttons must come back.
      .catch(() => ({ error: {} as { message?: string } }));
    setBusy('');
    if (err) setError(translateAuthError(err, t) ?? t('auth.errOtpResend'));
    else setInfo(t('si.codeResent'));
    // Cooldown starts either way. The usual cause of a failure here is having
    // hit the server-side send interval, and re-enabling the button at once
    // just invites the same error again.
    startResend();
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clear();
    const problems: Problems = {};
    if (!looksLikeEmail(email)) problems.email = t('si.errEmail');
    // v1.20 (limecore#73) — the server's rule, with its own symbol set: the
    // old /[^A-Za-z0-9]/ ticked an `ä` or a space the server then refused. The
    // checklist marks what is still missing.
    if (!meetsPasswordRule(password)) { setPwFlag(true); problems.password = true; }
    if (refuse(problems)) return;
    setBusy('form');
    const { error } = await withCaptcha((captchaToken) =>
      supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          // The name is optional (NCC#526): nothing is sent when it is blank.
          data: fullName.trim() ? { full_name: fullName.trim() } : {},
          captchaToken,
        },
      }))
      .catch(() => ({ error: {} as { message?: string } }));
    setBusy('');
    if (error) {
      setError(translateAuthError(error, t) ?? t('auth.errNetwork'));
      return;
    }
    setSent(true);
  };

  const messages = <>{error && <Msg kind="error">{error}</Msg>}{info && <Msg kind="info">{info}</Msg>}</>;
  const field = (name: keyof Problems, set: (v: string) => void) => {
    const problem = bad[name];
    return {
      disabled: busy === 'form',
      error: typeof problem === 'string' ? problem : '',
      onChange: (v: string) => { set(v); setError(null); setBad((b) => ({ ...b, [name]: '' })); },
    };
  };

  // AUTH-2 — the emailed link still works; this screen adds the code as a
  // second way through. The same token backs both, so there is no flag day and
  // older emails keep working.
  if (sent) {
    return (
      <SignInPage screen="code" onBack={() => { clear(); setOtpCode(''); setSent(false); }}>
        <Head title={t('si.codeTitle')}><WithEmail k="si.codeSent" email={email} /></Head>
        <form className="si-form" ref={form} onSubmit={onVerify} noValidate>
          <Field code label={t('si.codeLabel')} helper={t('si.codeValid')} inputMode="numeric" autoComplete="one-time-code" value={otpCode}
            {...field('code', (v) => setOtpCode(v.replace(/\D/g, '').slice(0, OTP_MAX)))} />
          <div className="si-group">
            {messages}
            <Submit label={t('si.confirm')} busy={busy === 'form'} disabled={!!busy} />
            <LinkBtn onClick={() => void onResend()} disabled={!!busy || resendIn > 0}>
              {resendIn > 0 ? t('si.resendIn', { secs: resendIn }) : t('si.resend')}
            </LinkBtn>
          </div>
        </form>
      </SignInPage>
    );
  }

  // GDPR Art. 8 — consent for an information society service is only valid from
  // 16 (13 in some member states). We cannot verify ages and are not expected
  // to, but the policy states the limit, so this form does too (AgeNote). It
  // also points at the option that needs no account at all.
  return (
    <SignInPage screen="create" onBack={() => navigate('/auth/login', { replace: true, state: { email } })}>
      <Head title={t('si.create')} />
      <form className="si-form" ref={form} onSubmit={onSubmit} noValidate>
        <div className="si-fields">
          <Field label={t('si.name')} helper={t('si.nameHelp')} type="text" name="name" autoComplete="name" value={fullName} {...field('name', setFullName)} />
          <Field label={t('auth.emailLabel')} type="email" name="email" autoComplete="email" value={email} {...field('email', (v) => setEmail(v.trim()))} />
          <div className="si-group">
            <Field label={t('auth.passwordLabel')} type="password" name="password" autoComplete="new-password" value={password}
              rules="signup-pw-rules" {...field('password', setPassword)} aria-invalid={pwFlag && !meetsPasswordRule(password) ? true : undefined} />
            <PasswordChecklist id="signup-pw-rules" password={password} flagMissing={pwFlag} />
          </div>
        </div>
        <div className="si-group">
          <AgeNote />
          {messages}
          <Submit label={t('si.create')} busyLabel={t('si.creating')} busy={busy === 'form'} disabled={!!busy} />
          <Swap question={t('si.have')} label={t('si.signIn')} onClick={() => navigate('/auth/login', { replace: true, state: { email, screen: 'signin' } })} disabled={!!busy} />
        </div>
      </form>
    </SignInPage>
  );
}
