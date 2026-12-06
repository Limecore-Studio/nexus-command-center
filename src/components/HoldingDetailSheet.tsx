// Tappable detail view for one holding. Slides up from the bottom on row tap.
//
// Pulls metric + recommendations + news lazily via the store's
// fetchHoldingDetail action. Cache-backed, so subsequent opens are instant.
//
// Free-tier Finnhub returns nothing useful for ETFs or international tickers.
// In that case we don't pretend — we render a friendly "Data unavailable for
// this ticker" message and keep the logo + identity header.

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { formatLocale } from '../utils/formatters';
import { timeAgo } from '../i18n/lazy/ui';
import '../i18n/lazy/portfolio'; // fin.pfDetail.* (NCC#373, loaded with this sheet)
import BottomSheet from './BottomSheet';
import SparkLine from './SparkLine';
import { useFinanceStore } from '../store/useFinanceStore';
import type { PortfolioHolding } from '../types/finance';
import { SUCCESS, DANGER, INK_MUTE } from '../lib/themeColors';
import Glyph from './Glyph';

interface Props {
  holding: PortfolioHolding | null;
  onClose: () => void;
  /**
   * v1.9 Item 14b #7 — render the body directly instead of inside a bottom
   * sheet, for the desktop watchlist's detail pane. A sheet is the right
   * gesture on a phone and the wrong one beside a list on a 1600px window,
   * where the whole point is that the detail is ALREADY visible.
   *
   * Deliberately a flag rather than a second component: the body is 150 lines
   * of live-data rendering, and two copies of it would drift the moment either
   * one gained a field.
   */
  inline?: boolean;
}

function fmtNum(n: number | undefined, digits = 2): string {
  if (n == null) return '—';
  return n.toLocaleString(formatLocale(), { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

// Compact market cap (Finnhub returns millions of USD): "$1.2T" in English,
// "1,2 bilj. $" in Finnish (NCC#373; the T/B/M suffixes were English).
function fmtMarketCap(millions: number | undefined): string {
  if (millions == null) return '—';
  return new Intl.NumberFormat(formatLocale(), {
    style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1,
  }).format(millions * 1_000_000);
}

const pct = (n: number, digits: number) =>
  new Intl.NumberFormat(formatLocale(), { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n / 100);

export default function HoldingDetailSheet({ holding, onClose, inline = false }: Props) {
  const { t } = useTranslation();
  const open = holding != null;
  const tickerKey = holding ? holding.ticker.toUpperCase() : '';
  const profile = useFinanceStore((s) => (tickerKey ? s.companyProfiles[tickerKey] : undefined));
  const metric = useFinanceStore((s) => (tickerKey ? s.stockMetrics[tickerKey] : undefined));
  const recommendations = useFinanceStore((s) =>
    tickerKey ? s.recommendations[tickerKey] : undefined,
  );
  const news = useFinanceStore((s) => (tickerKey ? s.companyNews[tickerKey] : undefined));
  const loading = useFinanceStore((s) => (tickerKey ? s.detailLoading[tickerKey] : false));
  // Use the appropriate sparkline key: stocks/etf upper-case ticker, crypto lower-case id.
  const sparkline = useFinanceStore((s) =>
    holding
      ? s.sparklines[
          holding.assetType === 'crypto' ? holding.ticker.toLowerCase() : tickerKey
        ]
      : undefined,
  );
  const stockQuote = useFinanceStore((s) =>
    holding ? s.stockQuotes.find((q) => q.ticker === holding.ticker) : undefined,
  );
  const fetchHoldingDetail = useFinanceStore((s) => s.fetchHoldingDetail);

  useEffect(() => {
    if (open && holding && (holding.assetType === 'stock' || holding.assetType === 'etf')) {
      void fetchHoldingDetail(holding.ticker);
    }
  }, [open, holding, fetchHoldingDetail]);

  if (!holding) {
    // Inline callers own their own empty state — the pane says "pick a ticker",
    // which a closed sheet cannot.
    return inline ? null : <BottomSheet open={false} onClose={onClose}>{null}</BottomSheet>;
  }

  const isEquity = holding.assetType === 'stock' || holding.assetType === 'etf';
  const dayChange = stockQuote?.quote.dp ?? 0;
  const trend = dayChange >= 0 ? 'up' : 'down';

  // Most-recent recommendation row (Finnhub returns 1 per month).
  const latestRec = recommendations?.[0];
  const recTotal = latestRec
    ? latestRec.strongBuy + latestRec.buy + latestRec.hold + latestRec.sell + latestRec.strongSell
    : 0;

  const body = (
    <div
      className={
        inline
          ? 'space-y-4 max-h-[calc(100vh-9rem)] overflow-y-auto pe-1'
          : 'space-y-4 max-h-[70vh] overflow-y-auto'
      }
    >
        {/* Identity row — logo, name, current price + day change */}
        <div className="flex items-start gap-3">
          {profile?.logo ? (
            <img
              src={profile.logo}
              alt=""
              className="w-12 h-12 rounded-md bg-surface2 object-contain border border-border/40"
              onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')}
            />
          ) : (
            <div className="w-12 h-12 rounded-md bg-surface2 border border-border/40 flex items-center justify-center text-text-muted text-xs">
              <Glyph
                name={holding.assetType === 'crypto' ? 'crypto' : holding.assetType === 'etf' ? 'etf' : holding.assetType === 'bond' || holding.assetType === 'custom' ? 'investment' : 'stock'}
                size={20}
              />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="font-heading font-semibold text-sm truncate">
              {profile?.name || holding.name}
            </div>
            <div className="text-[0.625rem] uppercase tracking-wider text-text-muted">
              {profile?.exchange || t(`fin.assetClass.${holding.assetType}`, { defaultValue: holding.assetType })}
              {profile?.country && ` · ${profile.country}`}
              {profile?.finnhubIndustry && ` · ${profile.finnhubIndustry}`}
              {holding.sectorOverride && !profile?.finnhubIndustry && ` · ${holding.sectorOverride}`}
            </div>
          </div>
          {stockQuote && (
            <div className="text-end flex-shrink-0">
              <div className="font-heading font-bold text-base">
                {stockQuote.currency} {fmtNum(stockQuote.quote.c)}
              </div>
              <div className={`text-xs ${dayChange >= 0 ? 'text-success' : 'text-danger'}`}>
                {dayChange >= 0 ? '↑' : '↓'} {pct(Math.abs(dayChange), 2)}
              </div>
            </div>
          )}
        </div>

        {/* Sparkline */}
        {sparkline && sparkline.length >= 2 && (
          <div>
            <div className="text-[0.625rem] uppercase tracking-wider text-text-muted mb-1">
              {t('fin.pfDetail.price7d')}
            </div>
            <SparkLine data={sparkline} height={48} trend={trend} />
          </div>
        )}

        {/* Fundamentals grid — only for equities, only if we have data */}
        {isEquity && (
          <div>
            <div className="text-[0.625rem] uppercase tracking-wider text-text-muted mb-2">
              {t('fin.pfDetail.fundamentals')}
            </div>
            {loading && !metric ? (
              <div className="text-xs text-text-muted text-center py-3">{t('common.loading')}</div>
            ) : !metric ? (
              <div className="text-xs text-text-muted text-center py-3">
                {t('fin.pfDetail.noFundamentals')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <Metric label={t('fin.pfDetail.pe')} value={fmtNum(metric.peNormalized, 1)} />
                <Metric label={t('fin.pfDetail.pb')} value={fmtNum(metric.pbRatio, 2)} />
                <Metric label={t('fin.pfDetail.beta')} value={fmtNum(metric.beta, 2)} />
                <Metric label={t('fin.pfDetail.eps')} value={fmtNum(metric.epsAnnual, 2)} />
                <Metric label={t('fin.pfDetail.roe')} value={metric.roe != null ? pct(metric.roe, 1) : '—'} />
                <Metric
                  label={t('fin.pfDetail.divYield')}
                  value={metric.dividendYield != null ? pct(metric.dividendYield, 2) : '—'}
                />
                <Metric label={t('fin.pfDetail.marketCap')} value={fmtMarketCap(metric.marketCap)} />
                <Metric
                  label={t('fin.pfDetail.range52w')}
                  value={
                    metric.low52w != null && metric.high52w != null
                      ? `${fmtNum(metric.low52w)} – ${fmtNum(metric.high52w)}`
                      : '—'
                  }
                />
              </div>
            )}
          </div>
        )}

        {/* Analyst recommendations bar */}
        {isEquity && latestRec && recTotal > 0 && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 mb-1">
              <div className="text-[0.625rem] uppercase tracking-wider text-text-muted">
                {t('fin.pfDetail.consensus')}
              </div>
              <div className="text-[0.5625rem] text-text-muted">
                {t('fin.pfDetail.analysts', { count: recTotal, period: latestRec.period.slice(0, 7) })}
              </div>
            </div>
            <div className="flex w-full h-3 rounded-sm overflow-hidden">
              {/* Diverging scale: deep green -> green -> NEUTRAL -> red -> deep
                  red. Hold used to be amber, which read as a caution rather
                  than as the middle of a scale — and amber is now reserved for
                  the live reading. Neutral grey is what "no opinion" looks
                  like. */}
              <RecSeg n={latestRec.strongBuy} total={recTotal} color="#3D7A55" />
              <RecSeg n={latestRec.buy} total={recTotal} color={SUCCESS} />
              <RecSeg n={latestRec.hold} total={recTotal} color={INK_MUTE} />
              <RecSeg n={latestRec.sell} total={recTotal} color={DANGER} />
              <RecSeg n={latestRec.strongSell} total={recTotal} color="#8F3A33" />
            </div>
            <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-[0.5625rem] mt-1 text-text-muted">
              <span>{t('fin.pfDetail.strongBuy')} {latestRec.strongBuy}</span>
              <span>{t('fin.pfDetail.buy')} {latestRec.buy}</span>
              <span>{t('fin.pfDetail.hold')} {latestRec.hold}</span>
              <span>{t('fin.pfDetail.sell')} {latestRec.sell}</span>
              <span>{t('fin.pfDetail.strongSell')} {latestRec.strongSell}</span>
            </div>
          </div>
        )}

        {/* News list */}
        {isEquity && (
          <div>
            <div className="text-[0.625rem] uppercase tracking-wider text-text-muted mb-2">
              {t('fin.pfDetail.news')}
            </div>
            {loading && !news ? (
              <div className="text-xs text-text-muted text-center py-3">{t('common.loading')}</div>
            ) : !news || news.length === 0 ? (
              <div className="text-xs text-text-muted text-center py-3">
                {t('fin.pfDetail.noNews')}
              </div>
            ) : (
              <div className="space-y-2">
                {news.slice(0, 5).map((n) => (
                  <a
                    key={n.id}
                    href={n.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block py-2 border-b border-border/40 last:border-0 active:bg-surface2/50"
                  >
                    <div className="text-xs font-medium leading-snug line-clamp-2">
                      {n.headline}
                    </div>
                    <div className="text-[0.625rem] text-text-muted mt-0.5">
                      {n.source} · {timeAgo(n.datetime)}
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Crypto sheet stays minimal — Finnhub doesn't cover crypto */}
        {!isEquity && (
          <div className="text-xs text-text-muted text-center py-3">
            {t('fin.pfDetail.cryptoNote')}
          </div>
        )}
    </div>
  );

  if (inline) return body;
  return (
    <BottomSheet open={open} onClose={onClose} title={holding.ticker.toUpperCase()}>
      {body}
    </BottomSheet>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-baseline gap-2">
      <span className="text-text-muted text-[0.625rem] uppercase tracking-wider min-w-0">{label}</span>
      <span className="font-medium tabular-nums flex-shrink-0">{value}</span>
    </div>
  );
}

function RecSeg({ n, total, color }: { n: number; total: number; color: string }) {
  if (n <= 0) return null;
  const pct = (n / total) * 100;
  return <div style={{ width: `${pct}%`, backgroundColor: color }} />;
}
