import { useTranslation } from 'react-i18next';
import type { Insight } from '../lib/crossDomainSignals';
import { insightText } from '../lib/insightText';

// v1.24 (E7/E8): one rule for a Life pattern on Home and on Life. The finding
// is body-large in ink, never red or green: it states a correlation, not a
// verdict. The tone is a small marker, word plus shape, so it never rests on
// colour. The arrow follows the direction of the change (↑ more, ↓ less).

const TONE: Record<Insight['tone'], { shape: string; key: string; dot: string }> = {
  negative: { shape: '◆', key: 'life.pat.toneWatch', dot: 'text-warning' },
  positive: { shape: '●', key: 'life.pat.toneGood', dot: 'text-success' },
  neutral: { shape: '○', key: 'life.pat.toneNeutral', dot: 'text-text-muted' },
};

/** "◆ Watch" / "● Good" / "○ Neutral", in ink-2 with a tinted shape. */
export function ToneMark({ tone }: { tone: Insight['tone'] }) {
  const { t } = useTranslation();
  const m = TONE[tone];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-text-muted whitespace-nowrap">
      <span aria-hidden className={m.dot}>{m.shape}</span>
      {t(m.key)}
    </span>
  );
}

/** The finding and its evidence, with the correlation caveat. */
export function PatternFinding({ insight }: { insight: Insight }) {
  const { t } = useTranslation();
  const text = insightText(t, insight.copy);
  const arrow = insight.copy.dir === 'more' ? '↑' : '↓';
  return (
    <div>
      <p className="flex items-start gap-2 text-lg leading-[1.4] text-text">
        <span aria-hidden className="flex-none">{arrow}</span>
        <span>{text.headline}</span>
      </p>
      <p className="mt-1 text-xs text-text-muted">
        {text.detail} {t('life.pat.notCause')}
      </p>
    </div>
  );
}
