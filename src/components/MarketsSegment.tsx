// Markets segment — v1.4. The third Finance view. Macro snapshot: global
// indices, EUR FX pairs, benchmark rates, commodities, and an economic-event
// countdown. Fetches on mount (5-min cache in the store), with a manual
// refresh and a stale indicator when a refresh falls back to cached data.

import { useEffect } from 'react';
import { formatCurrency, formatLocale, formatPercent } from '../utils/formatters';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import SparkLine from './SparkLine';
import { useMarketsStore, type MacroRate, type SentimentGauge } from '../store/useMarketsStore';
import { upcomingEvents, eventLabelKey, EVENT_ICONS } from '../data/economicCalendar';
import Glyph from './Glyph';
import SectorsCard from './SectorsCard';
import { useSectorsStore } from '../store/useSectorsStore';
import '../i18n/lazy/markets'; // markets.rate.* (NCC#361, loaded with this segment)

export default function MarketsSegment() {
  const { t } = useTranslation();
  const { indices, fxRates, macroRates, commodities, sentiment, isLoading, stale, lastFetched, fetchMarkets } =
    useMarketsStore();

  useEffect(() => {
    void fetchMarkets();
  }, [fetchMarkets]);

  const events = upcomingEvents(5);
  const empty = indices.length === 0 && fxRates.length === 0 && commodities.length === 0 && macroRates.length === 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[0.625rem] uppercase tracking-[0.15em] text-text-muted">
          {lastFetched
            ? t('markets.updated', { time: minutesAgo(lastFetched, t) })
            : isLoading
              ? t('markets.loading')
              : t('markets.title')}
          {stale && (
            <span className="text-warning inline-flex items-center gap-1 align-middle">
              {' · '}<Glyph name="warning" size={11} />{t('markets.cached')}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            void fetchMarkets({ force: true });
            // v1.24 (NCC#362): and any sector region already loaded, past its 6 h cache.
            const sectors = useSectorsStore.getState();
            for (const region of ['us', 'eu'] as const) {
              if (sectors.rows[region]) void sectors.load(region, { force: true });
            }
          }}
          disabled={isLoading}
          className="chip-micro press-spring disabled:opacity-40"
        >
          {isLoading ? '…' : <><Glyph name="refresh" size={11} />{t('markets.refresh')}</>}
        </button>
      </div>

      {empty && isLoading && <SkeletonRows />}

      {empty && !isLoading && (
        <div className="card text-center text-xs text-text-muted py-6">
          {/* NCC#411: the store's error is a diagnostic in English; the user gets the translated line. */}
          {t('markets.noData')}
          <div className="text-[0.625rem] mt-1">{t('markets.retryHint')}</div>
        </div>
      )}

      {indices.length > 0 && (
        <Section title={t('markets.indices')}>
          {indices.map((i) => (
            <QuoteRow key={i.ticker} label={i.label} value={fmtNum(i.price)} change={i.changePercent} spark={i.spark} />
          ))}
        </Section>
      )}

      {/* v1.24 (NCC#362): between Indices and Sentiment, as the spike proposed. */}
      {!empty && <SectorsCard />}

      <SentimentSection sentiment={sentiment} />

      {fxRates.length > 0 && (
        <Section title={t('markets.fx')}>
          {fxRates.map((f) => (
            <QuoteRow key={f.pair} label={f.pair} value={fmtNum(f.rate, 4)} change={f.changePercent} spark={f.spark} />
          ))}
        </Section>
      )}

      {macroRates.length > 0 && (
        <Section title={t('markets.rates')}>
          {macroRates.map((r) => (
            <RateRow key={r.key} rate={r} />
          ))}
          <div className="text-[0.5625rem] text-text-muted mt-1.5">{t('markets.rate.source')}</div>
        </Section>
      )}

      {commodities.length > 0 && (
        <Section title={t('markets.assets.title')}>
          {commodities.map((c) => (
            <CommodityRow
              key={c.key}
              label={t(`markets.assets.${c.key}`)}
              value={formatCurrency(c.price, c.currency)}
              change={c.changePercent}
            />
          ))}
        </Section>
      )}

      <Section title={t('markets.calendar')}>
        {events.length === 0 && (
          <div className="text-[0.6875rem] text-text-muted text-center py-2">{t('markets.noEvents')}</div>
        )}
        {events.map((e) => (
          <div key={`${e.date}-${e.type}-${e.region}`} className="flex items-center gap-2 py-1.5 border-b border-border/30 last:border-0">
            <CountdownBadge daysUntil={e.daysUntil} isToday={e.isToday} />
            <Glyph name={EVENT_ICONS[e.type]} size={14} className="text-text-muted" />
            <div className="flex-1 min-w-0">
              <div className="text-xs truncate">{t(eventLabelKey(e))}</div>
              <div className="text-[0.625rem] text-text-muted">{fmtEventDate(e.date)}</div>
            </div>
            <span className="text-[0.5625rem] uppercase tracking-wider text-text-muted">{e.region}</span>
          </div>
        ))}
      </Section>
    </div>
  );
}

// ── Section shell ──────────────────────────────────────────────────────────
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card">
      <div className="text-[0.625rem] uppercase tracking-[0.15em] text-text-muted mb-2">{title}</div>
      <div>{children}</div>
    </div>
  );
}

// ── Index / FX row: label · value · change% arrow · sparkline ───────────────
function QuoteRow({ label, value, change, spark }: { label: string; value: string; change: number; spark: number[] }) {
  return (
    <div className="flex items-center gap-2 py-1.5 border-b border-border/30 last:border-0">
      <div className="w-24 flex-shrink-0">
        <div className="text-xs font-heading font-semibold truncate">{label}</div>
        <div className="text-[0.625rem] text-text-muted">{value}</div>
      </div>
      <div className="flex-1 min-w-0 h-5">
        {spark.length >= 2 ? <SparkLine data={spark} height={20} /> : <div className="h-5" />}
      </div>
      <ChangePill change={change} />
    </div>
  );
}

// ── Sentiment: VIX row + Fear & Greed gauge ────────────────────────────────
function SentimentSection({ sentiment }: { sentiment: SentimentGauge }) {
  const { t } = useTranslation();
  const { vix, fearGreed } = sentiment;
  if (!vix && !fearGreed) return null;
  return (
    <Section title={t('markets.sentiment')}>
      {vix && (
        <div className="flex items-center gap-2 py-1.5 border-b border-border/30 last:border-0">
          <div className="flex-1 min-w-0">
            <div className="text-xs font-heading font-semibold truncate">{t('markets.vix')}</div>
            <div className="text-[0.625rem] text-text-muted">{fmtNum(vix.value)} · {t('markets.fearGauge')}</div>
          </div>
          <ChangePill change={vix.changePercent} />
        </div>
      )}
      {fearGreed && <FearGreedGauge score={fearGreed.score} />}
    </Section>
  );
}

function fearGreedTone(score: number): { bar: string; text: string } {
  if (score < 25) return { bar: 'bg-danger', text: 'text-danger' };
  if (score < 45) return { bar: 'bg-warning', text: 'text-warning' };
  if (score <= 55) return { bar: 'bg-text-muted', text: 'text-text-muted' };
  if (score <= 75) return { bar: 'bg-success/80', text: 'text-success' };
  return { bar: 'bg-success', text: 'text-success' };
}

// Translated 0–100 band label — derived from score so it localizes regardless
// of the (English) rating string the CNN endpoint returns.
function fearGreedRating(score: number, t: TFunction): string {
  if (score < 25) return t('markets.extremeFear');
  if (score < 45) return t('markets.fear');
  if (score <= 55) return t('markets.neutral');
  if (score <= 75) return t('markets.greed');
  return t('markets.extremeGreed');
}

function FearGreedGauge({ score }: { score: number }) {
  const { t } = useTranslation();
  const tone = fearGreedTone(score);
  const clamped = Math.max(0, Math.min(100, score));
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-heading font-semibold">{t('markets.fearGreed')}</span>
        <span className={`text-xs font-heading font-semibold ${tone.text}`}>{score} · {fearGreedRating(score, t)}</span>
      </div>
      <div className="relative h-2 rounded-full bg-surface2 overflow-hidden" aria-hidden>
        <div
          className={`absolute inset-y-0 start-0 rounded-full ${tone.bar}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <div className="flex justify-between text-[0.5625rem] uppercase tracking-wider text-text-muted mt-1">
        <span>{t('markets.extremeFear')}</span>
        <span>{t('markets.extremeGreed')}</span>
      </div>
    </div>
  );
}

// ── Commodity row: label · value · change% · inline day-change bar ──────────
function CommodityRow({ label, value, change }: { label: string; value: string; change: number }) {
  // Bar width ∝ |change| / 3, clamped to 32px. Positive cyan, negative red.
  const width = Math.min(32, (Math.abs(change) / 3) * 32);
  const positive = change >= 0;
  return (
    <div className="flex items-center gap-2 py-1.5 border-b border-border/30 last:border-0">
      <div className="flex-1 min-w-0">
        <div className="text-xs font-heading font-semibold truncate">{label}</div>
        <div className="text-[0.625rem] text-text-muted">{value}</div>
      </div>
      <div className="relative w-8 h-3 rounded-sm bg-surface2 overflow-hidden" aria-hidden>
        <div
          className={`absolute inset-y-0 left-0 ${positive ? 'bg-primary/60' : 'bg-danger/60'}`}
          style={{ width: `${width}px` }}
        />
      </div>
      <ChangePill change={change} />
    </div>
  );
}

// ── Rate row: label + note · year sparkline · value + 1-month change ─────────
// v1.23 (NCC#361). Laid out like QuoteRow above, with one deliberate
// difference: the line and the change are neutral ink, not green/red. A rate
// going up is good news for a saver and bad news for a borrower, so the row
// shows direction without passing judgement.
const MONTHLY: ReadonlySet<MacroRate['key']> = new Set(['euribor3m', 'euribor6m', 'euribor12m']);

function rateNote(rate: MacroRate, t: TFunction): string {
  if (MONTHLY.has(rate.key)) {
    // `YYYY-MM` → "Nov 2026 average": the ECB publishes Euribor monthly.
    const [y, m] = rate.asOf.split('-').map(Number);
    const month = new Date(y, m - 1, 1).toLocaleDateString(formatLocale(), { month: 'short', year: 'numeric' });
    return t('markets.rate.monthlyAvg', { month });
  }
  if (rate.key === 'fedFunds') return t('markets.rate.upperBound');
  if (rate.key === 'ecbDeposit') return t('markets.rate.policy');
  return t('markets.rate.yield');
}

function RateRow({ rate }: { rate: MacroRate }) {
  const { t } = useTranslation();
  const c = rate.change1m;
  const flat = c == null || Math.abs(c) < 0.005;
  const arrow = flat ? '→' : c > 0 ? '↑' : '↓';
  return (
    <div className="flex items-center gap-2 py-1.5 border-b border-border/30 last:border-0">
      <div className="w-28 flex-shrink-0 min-w-0">
        <div className="text-xs font-heading font-semibold truncate">{t(`markets.rate.${rate.key}`)}</div>
        <div className="text-[0.625rem] text-text-muted truncate">{rateNote(rate, t)}</div>
      </div>
      <div className="flex-1 min-w-0 h-5">
        {rate.spark.length >= 2 ? <SparkLine data={rate.spark} height={20} trend="flat" /> : <div className="h-5" />}
      </div>
      <div className="w-16 flex-shrink-0 text-end leading-tight">
        <div className="text-xs font-heading font-semibold tabular-nums">{formatPercent(rate.value, 2)}</div>
        <div
          className="text-[0.625rem] font-heading tabular-nums text-text-muted whitespace-nowrap"
          aria-label={c == null ? undefined : t('markets.rate.changeAria', { change: fmtSigned(c) })}
        >
          {c == null ? '—' : `${fmtSigned(c)} ${t('markets.rate.pp')} ${arrow}`}
        </div>
      </div>
    </div>
  );
}

function fmtSigned(n: number): string {
  const body = Math.abs(n).toLocaleString(formatLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n > 0.004 ? `+${body}` : n < -0.004 ? `−${body}` : body;
}

// ── Change % arrow pill ────────────────────────────────────────────────────
function ChangePill({ change }: { change: number }) {
  const flat = Math.abs(change) < 0.005;
  const arrow = flat ? '→' : change > 0 ? '↑' : '↓';
  const tone = flat ? 'text-text-muted' : change > 0 ? 'text-success' : 'text-danger';
  return (
    <span className={`text-[0.6875rem] font-heading whitespace-nowrap w-16 text-end ${tone}`}>
      {change > 0 && !flat ? '+' : ''}
      {formatPercent(change, 2)} {arrow}
    </span>
  );
}

// ── Days-until badge ───────────────────────────────────────────────────────
function CountdownBadge({ daysUntil, isToday }: { daysUntil: number; isToday: boolean }) {
  const { t } = useTranslation();
  const tone = isToday
    ? 'bg-danger/15 text-danger border-danger/40'
    : daysUntil <= 7
      ? 'bg-danger/10 text-danger border-danger/30'
      : daysUntil <= 14
        ? 'bg-warning/10 text-warning border-warning/30'
        : 'bg-surface2 text-text-muted border-border';
  return (
    <span className={`text-[0.5625rem] font-heading font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-sm border w-10 text-center flex-shrink-0 ${tone}`}>
      {isToday ? t('markets.today') : `${daysUntil}d`}
    </span>
  );
}

function SkeletonRows() {
  return (
    <div className="card space-y-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex items-center gap-2 py-1.5">
          <div className="w-24 h-4 rounded-sm bg-surface2 animate-pulse" />
          <div className="flex-1 h-5 rounded-sm bg-surface2 animate-pulse" />
          <div className="w-16 h-4 rounded-sm bg-surface2 animate-pulse" />
        </div>
      ))}
    </div>
  );
}

// ── Formatting helpers ─────────────────────────────────────────────────────
function fmtNum(n: number, decimals = 2): string {
  return n.toLocaleString(formatLocale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function minutesAgo(ts: number, t: TFunction): string {
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins <= 0) return t('markets.justNow');
  if (mins < 60) return t('markets.minAgo', { count: mins });
  const hrs = Math.floor(mins / 60);
  return t('markets.hrAgo', { count: hrs });
}

function fmtEventDate(iso: string): string {
  const [y, m, d] = iso.split('-').map((p) => parseInt(p, 10));
  return new Date(y, m - 1, d).toLocaleDateString(formatLocale(), { month: 'short', day: 'numeric' });
}
