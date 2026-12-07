import { useTranslation } from 'react-i18next';
import BottomSheet from './BottomSheet';
import { formatLocale } from '../utils/formatters';
import { TIER_KEY } from '../i18n/lazy/portfolio'; // + fin.insSheet.* (NCC#373)
import type { CompositeRating, CompositeBreakdown } from '../lib/insightsScore';
import type { FundamentalRating, FundamentalBreakdown } from '../lib/fundamentalsScore';
import type { SignalResult } from '../lib/insightSignals';

/**
 * Bottom sheet showing the per-signal breakdown for one composite rating.
 * v1.2 — generalized to render either a Technical (5-signal) or
 * Fundamental (8-signal) rating; both branches use the same SignalRow
 * primitive because their `SignalResult` shape is shared.
 *
 * Each signal row renders:
 *   - signal name
 *   - score visualized as a horizontal bar centered on 0 (bullish right,
 *     bearish left)
 *   - one-line detail
 *
 * Unavailable signals render as a muted "—" row so the user understands the
 * composite was computed on partial data.
 */

type AnyRating =
  | { kind: 'technical'; rating: CompositeRating }
  | { kind: 'fundamental'; rating: FundamentalRating };

interface Props {
  open: boolean;
  onClose: () => void;
  rating: AnyRating | null;
}

// NCC#373: labels and footnotes come from the lazy portfolio catalogue
// (fin.insSheet.<key>), keyed by the breakdown field names.
const TECHNICAL_KEYS: (keyof CompositeBreakdown)[] = ['rsi', 'sma', 'momentum', 'volume', 'sentiment'];
const FUNDAMENTAL_KEYS: (keyof FundamentalBreakdown)[] = [
  'peVsSector', 'pbRatio', 'psVsSector', 'pegRatio', 'debtToEquity', 'revenueGrowth', 'earningsSurprise', 'analystConsensus',
];

export default function InsightsBreakdownSheet({ open, onClose, rating }: Props) {
  const { t } = useTranslation();
  if (!rating) {
    return (
      <BottomSheet open={open} onClose={onClose} title={t('fin.ov.insights')}>
        <div className="text-xs text-text-muted py-6 text-center">
          {t('fin.insSheet.empty')}
        </div>
      </BottomSheet>
    );
  }

  const { rating: r } = rating;
  const isFundamental = rating.kind === 'fundamental';
  const known: string[] = isFundamental ? FUNDAMENTAL_KEYS : TECHNICAL_KEYS;
  const labelFor = (key: string) => (known.includes(key) ? t(`fin.insSheet.${key}`) : key);
  const entries = Object.entries(r.breakdown) as [string, SignalResult][];
  const tabPrefix = isFundamental ? t('fin.ins.fundamental') : t('fin.ins.technical');
  const footnote = isFundamental ? t('fin.insSheet.fundNote') : t('fin.insSheet.techNote');

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`${r.ticker} · ${t(TIER_KEY[r.tier])}`}
    >
      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div className="font-heading font-bold text-3xl tracking-tight">
            {r.score >= 0 ? '+' : ''}{r.score.toFixed(0)}
          </div>
          <div className="text-[0.625rem] text-text-muted uppercase tracking-wider">
            {tabPrefix} · {new Date(r.computedAt).toLocaleTimeString(formatLocale(), { hour: '2-digit', minute: '2-digit' })}
          </div>
        </div>
        {r.partial && (
          <div className="alert alert-warn">
            {t('fin.insSheet.partial')}
          </div>
        )}
        <div className="space-y-2.5 stagger-children">
          {entries.map(([key, signal]) => (
            <SignalRow key={key} label={labelFor(key)} signal={signal} />
          ))}
        </div>
        <div className="text-[0.625rem] text-text-muted text-center">
          {footnote}
        </div>
      </div>
    </BottomSheet>
  );
}

interface SignalRowProps {
  label: string;
  signal: SignalResult;
}

function SignalRow({ label, signal }: SignalRowProps) {
  if (!signal.available) {
    return (
      <div className="panel-2 p-3 opacity-60">
        <div className="flex items-baseline justify-between gap-2">
          <div className="font-heading font-semibold text-sm min-w-0">{label}</div>
          <div className="text-text-muted text-xs">—</div>
        </div>
        <div className="text-[0.625rem] text-text-muted mt-0.5">{signal.detail}</div>
      </div>
    );
  }
  // Bar visualization — width % of one half-track based on |score|/100.
  const half = Math.min(100, Math.abs(signal.score));
  const tone = signal.score > 0 ? 'success' : signal.score < 0 ? 'danger' : 'muted';
  const toneColor = tone === 'success'
    ? 'bg-success/70'
    : tone === 'danger'
      ? 'bg-danger/70'
      : 'bg-text-muted/50';
  const scoreText = tone === 'success'
    ? 'text-success'
    : tone === 'danger'
      ? 'text-danger'
      : 'text-text-muted';

  return (
    <div className="panel p-3">
      <div className="flex items-baseline justify-between">
        <div className="font-heading font-semibold text-sm">{label}</div>
        <div className={`text-xs font-medium ${scoreText}`}>
          {signal.score > 0 ? '+' : ''}{signal.score.toFixed(0)}
        </div>
      </div>
      <div className="text-[0.625rem] text-text-muted mt-0.5">{signal.label}</div>
      {/* Center-anchored bar — left half is bearish, right half bullish.
          The zero line sits at 50%; positive scores extend rightward, negatives
          leftward. */}
      <div className="relative h-1.5 mt-2 rounded-full bg-surface2 overflow-hidden">
        <div className="absolute top-0 bottom-0 left-1/2 w-px bg-text-muted/40" />
        <div
          className={`absolute top-0 bottom-0 ${toneColor}`}
          style={
            signal.score >= 0
              ? { left: '50%', width: `${half / 2}%` }
              : { right: '50%', width: `${half / 2}%` }
          }
        />
      </div>
      <div className="text-[0.625rem] text-text-muted mt-1.5">{signal.detail}</div>
    </div>
  );
}
