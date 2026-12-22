import { useTranslation } from 'react-i18next';
import { checkPassword, PASSWORD_MIN_LENGTH } from '../lib/passwordPolicy';
import '../i18n/passwordStrings'; // the auth.pw* strings (loaded on demand)

// v1.20 (limecore#73) — the password rule, shown before the server refuses it.
// Each item ticks as you type. `flagMissing` is set once a submit has failed on
// the rule, so the items still open turn to the danger colour instead of
// waiting quietly in grey. The submit button itself stays enabled. Styled in
// screens/auth/signin.css, with the only screens that show it.
const LABELS: Record<string, string> = {
  length: 'auth.pwRuleLength',
  lower: 'auth.pwRuleLower',
  upper: 'auth.pwRuleUpper',
  digit: 'auth.pwRuleDigit',
  symbol: 'auth.pwRuleSymbol',
};

export function PasswordChecklist({ password, flagMissing = false, id }: { password: string; flagMissing?: boolean; id?: string }) {
  const { t } = useTranslation();
  return (
    <ul id={id} aria-label={t('auth.pwRulesLabel')} className="pw-rules">
      {checkPassword(password).map(({ id: rule, ok }) => (
        <li key={rule} className={ok ? 'is-ok' : flagMissing ? 'is-missing' : ''}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d={`M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z${ok ? 'M8 12.300l2.700 2.700L16 9.500' : flagMissing ? 'M12 7.500v5.500M12 16.300v.2' : ''}`} />
          </svg>
          <span>{t(LABELS[rule], { n: PASSWORD_MIN_LENGTH })}</span>
          {ok && <span className="pw-rules-vh">{` — ${t('auth.pwRuleMet')}`}</span>}
        </li>
      ))}
    </ul>
  );
}
