// Markets store — v1.4. In-memory only (no Dexie, no cloud). Holds the macro
// snapshot rendered by the Finance → Markets segment: global indices, EUR FX
// pairs, central-bank / benchmark rates, and commodities. Data is fetched at
// runtime from Yahoo Finance (via the existing CapacitorHttp-backed layer), the
// ECB Data Portal and the New York Fed (api/rates.ts). Refreshes are gated to once per 5 minutes.

import { create } from 'zustand';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { getYahooQuote, getYahooSparkline, getYahooHistory } from '../api/yahoo';
import { fetchEcbRate, fetchFedFunds, summariseRate, type RateSummary } from '../api/rates';

interface MarketIndex {
  ticker: string;
  label: string;
  price: number;
  changePercent: number;
  spark: number[];
}

interface FxRateRow {
  pair: string; // 'EUR/USD'
  rate: number;
  changePercent: number;
  spark: number[];
}

// v1.23 (NCC#361) — rows are keyed (the UI translates the label) and carry a
// 1-month change in percentage points plus about a year of history.
export type MacroRateKey =
  | 'ecbDeposit'
  | 'fedFunds'
  | 'euribor3m'
  | 'euribor6m'
  | 'euribor12m'
  | 'bund10y'
  | 'us10y';

export interface MacroRate extends RateSummary {
  key: MacroRateKey;
}

/** v1.24 (NCC#362): rows are keyed and the UI translates the name. */
export type AssetKey = 'brent' | 'gold' | 'silver' | 'euroBonds' | 'reit';

export interface Commodity {
  key: AssetKey;
  price: number;
  currency: string;
  changePercent: number;
  spark: number[];
}

// v1.7 — market sentiment gauges surfaced on the Markets page: the CBOE
// Volatility Index (VIX, the "fear gauge") and CNN's Fear & Greed Index (0–100
// with a categorical rating). Either may be null when its source is unreachable.
export interface SentimentGauge {
  vix: { value: number; changePercent: number } | null;
  fearGreed: { score: number; rating: string } | null;
}

interface MarketsState {
  indices: MarketIndex[];
  fxRates: FxRateRow[];
  macroRates: MacroRate[];
  commodities: Commodity[];
  sentiment: SentimentGauge;
  lastFetched: number | null;
  isLoading: boolean;
  /** True when the last refresh failed but we're showing cached data. */
  stale: boolean;
  error: string | null;
  fetchMarkets: (opts?: { force?: boolean }) => Promise<void>;
}

const FRESH_MS = 5 * 60 * 1000;

const INDEX_DEFS: Array<{ ticker: string; label: string }> = [
  { ticker: '^GSPC', label: 'S&P 500' },
  { ticker: '^IXIC', label: 'Nasdaq' },
  { ticker: '^GDAXI', label: 'DAX' },
  { ticker: '^OMXH25', label: 'OMX Helsinki' },
];

const FX_DEFS: Array<{ ticker: string; pair: string }> = [
  { ticker: 'EURUSD=X', pair: 'EUR/USD' },
  { ticker: 'EURSEK=X', pair: 'EUR/SEK' },
  { ticker: 'EURNOK=X', pair: 'EUR/NOK' },
  { ticker: 'EURGBP=X', pair: 'EUR/GBP' },
];

// v1.24 (NCC#362): "Commodities & assets". Silver next to gold, plus two ETFs
// as the asset classes a young investor meets first: euro government bonds
// (the safe end, and the bond side of the Rates card) and global real estate.
// All Yahoo tickers, verified 2026-12-08; the ETFs are Xetra listings in EUR.
const COMMODITY_DEFS: Array<{ ticker: string; key: AssetKey }> = [
  { ticker: 'BZ=F', key: 'brent' },
  { ticker: 'GC=F', key: 'gold' },
  { ticker: 'SI=F', key: 'silver' },
  { ticker: 'EUNH.DE', key: 'euroBonds' }, // iShares Core € Govt Bond UCITS ETF
  { ticker: 'IQQ6.DE', key: 'reit' }, // iShares Developed Markets Property Yield UCITS ETF
];

// ── CNN Fear & Greed Index ─────────────────────────────────────────────────
// Unofficial but stable public endpoint powering CNN's own dashboard. Returns
// the current composite score (0–100) + a categorical rating. Native only —
// CapacitorHttp bypasses CORS and lets us send a browser-like UA (the endpoint
// 403s bare clients); on web dev it's simply omitted. Best-effort, like the ECB
// rates: any failure just drops the Fear & Greed row.
async function fetchFearGreed(): Promise<{ score: number; rating: string } | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const res = await CapacitorHttp.request({
      method: 'GET',
      url: 'https://production.dataviz.cnn.io/index/fearandgreed/graphdata',
      headers: {
        Accept: 'application/json',
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36',
      },
      connectTimeout: 8000,
      readTimeout: 8000,
    });
    if (res.status >= 400) return null;
    const body = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as {
      fear_and_greed?: { score?: number; rating?: string };
    };
    const score = body.fear_and_greed?.score;
    if (typeof score !== 'number' || !isFinite(score)) return null;
    const rounded = Math.round(score);
    const rating = body.fear_and_greed?.rating;
    return { score: rounded, rating: typeof rating === 'string' && rating ? rating : ratingFromScore(rounded) };
  } catch {
    return null;
  }
}

/** Fallback categorical rating from a 0–100 score, matching CNN's bands. */
function ratingFromScore(s: number): string {
  if (s < 25) return 'Extreme Fear';
  if (s < 45) return 'Fear';
  if (s <= 55) return 'Neutral';
  if (s <= 75) return 'Greed';
  return 'Extreme Greed';
}

/** US 10Y: today's quote on top of Yahoo's 6-month daily history (^TNX). */
async function fetchUs10y(force?: boolean): Promise<RateSummary | null> {
  const [quote, history] = await Promise.all([
    getYahooQuote('^TNX', { force }).catch(() => null),
    getYahooHistory('^TNX', { force }).catch(() => null),
  ]);
  const points = (history ?? []).map((bar) => ({
    date: new Date(bar.t * 1000).toISOString().slice(0, 10),
    value: bar.close,
  }));
  if (quote && Number.isFinite(quote.quote.c)) {
    points.push({ date: new Date().toISOString().slice(0, 10), value: quote.quote.c });
  }
  return summariseRate(points);
}

/** Display order: policy rates, then what loans follow, then long yields. */
const RATE_ORDER: MacroRateKey[] = ['ecbDeposit', 'fedFunds', 'euribor3m', 'euribor6m', 'euribor12m', 'bund10y', 'us10y'];

export const useMarketsStore = create<MarketsState>((set, get) => ({
  indices: [],
  fxRates: [],
  macroRates: [],
  commodities: [],
  sentiment: { vix: null, fearGreed: null },
  lastFetched: null,
  isLoading: false,
  stale: false,
  error: null,

  async fetchMarkets(opts = {}) {
    const { lastFetched, isLoading } = get();
    if (isLoading) return;
    if (!opts.force && lastFetched != null && Date.now() - lastFetched < FRESH_MS) {
      return; // still fresh — no-op
    }
    set({ isLoading: true, error: null });

    // v1.24 (NCC#411): how many quotes came from the network this refresh. A
    // quote served from the cache after a failed fetch still fills its row,
    // but must not make the whole refresh look live: that showed "Updated just
    // now" over yesterday's prices and then blocked a retry for FRESH_MS.
    let liveQuotes = 0;

    // Helper: one row = quote + sparkline. Returns null on failure so the row
    // is simply omitted rather than crashing the whole refresh.
    const loadQuote = async (ticker: string) => {
      const [q, spark] = await Promise.all([
        getYahooQuote(ticker, { force: opts.force }).catch(() => null),
        getYahooSparkline(ticker, { force: opts.force }).catch(() => null),
      ]);
      if (!q) return null;
      if (!q.stale) liveQuotes++;
      return { quote: q.quote, currency: q.currency, spark: spark ?? [] };
    };

    try {
      const [indexRows, fxRows, commodityRows, rateRows, vix, fearGreed] = await Promise.all([
        Promise.all(INDEX_DEFS.map(async (d) => {
          const r = await loadQuote(d.ticker);
          return r ? { ticker: d.ticker, label: d.label, price: r.quote.c, changePercent: r.quote.dp, spark: r.spark } : null;
        })),
        Promise.all(FX_DEFS.map(async (d) => {
          const r = await loadQuote(d.ticker);
          return r ? { pair: d.pair, rate: r.quote.c, changePercent: r.quote.dp, spark: r.spark } : null;
        })),
        Promise.all(COMMODITY_DEFS.map(async (d) => {
          const r = await loadQuote(d.ticker);
          return r ? { key: d.key, price: r.quote.c, currency: r.currency || 'USD', changePercent: r.quote.dp, spark: r.spark } : null;
        })),
        // v1.23 (NCC#361) — best-effort per row, like everything else here.
        Promise.all(
          RATE_ORDER.map(async (key): Promise<MacroRate | null> => {
            const r =
              key === 'fedFunds'
                ? await fetchFedFunds()
                : key === 'us10y'
                  ? await fetchUs10y(opts.force)
                  : await fetchEcbRate(key);
            return r ? { key, ...r } : null;
          }),
        ),
        // v1.7 — VIX (Yahoo) + CNN Fear & Greed. Best-effort; each null on failure.
        loadQuote('^VIX'),
        fetchFearGreed(),
      ]);

      const indices = indexRows.filter((x): x is MarketIndex => x != null);
      const fxRates = fxRows.filter((x): x is FxRateRow => x != null);
      const commodities = commodityRows.filter((x): x is Commodity => x != null);

      const macroRates = rateRows.filter((x): x is MacroRate => x != null);

      const sentiment: SentimentGauge = {
        vix: vix ? { value: vix.quote.c, changePercent: vix.quote.dp } : null,
        fearGreed,
      };

      const gotAnything =
        indices.length || fxRates.length || commodities.length || macroRates.length ||
        sentiment.vix != null || sentiment.fearGreed != null;

      // Live = something came from the network: a quote that was not a cache
      // fallback, an ECB / New York Fed rate (no cache), or Fear & Greed (no
      // cache). us10y is left out: it is built from cached Yahoo series.
      const live =
        liveQuotes > 0 || macroRates.some((r) => r.key !== 'us10y') || sentiment.fearGreed != null;

      set({
        indices,
        fxRates,
        commodities,
        macroRates,
        sentiment,
        isLoading: false,
        lastFetched: live ? Date.now() : get().lastFetched,
        stale: !live,
        error: gotAnything ? null : 'Could not reach market data sources',
      });
    } catch (e) {
      set({ isLoading: false, stale: true, error: (e as Error).message || 'Market refresh failed' });
    }
  },
}));
