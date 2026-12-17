// v1.24 (NCC#362) — market-wide sector performance for the Markets "Sectors"
// card: the 11 GICS-style sectors, US or Europe, over 1 day, 1 month and the
// year to date.
//
// Sources, keyless, through the Yahoo `chart` path the app already uses (the
// `/yfin/` Vercel rewrite on the web, the same route in electron/marketProxy.cjs
// on the desktop, CapacitorHttp on Android), so no new host or proxy route:
//   - US: the State Street SPDR Select Sector ETFs, one per GICS sector.
//   - Europe: the iShares STOXX Europe 600 sector ETFs on Xetra. STOXX uses
//     ICB sectors, so where the two differ the nearest one stands in:
//     financials = Banks, consumer discretionary = Personal & Household Goods,
//     materials = Basic Resources, communication = Telecommunications.
// Tickers verified against Yahoo on 2026-12-08 (all return a year of daily
// closes).
//
// One `range=1y&interval=1d` call per ETF gives all three periods. 1M and YTD
// don't need minute freshness, so a series is cached for 6 h; on the web every
// user's calls leave from Vercel's egress, which is the other reason to cache
// long. Only the region on screen is fetched.
import { fetchYahoo } from './yahoo';
import { shouldFetch, recordCall } from './cache';
import {
  SECTOR_KEYS,
  SECTOR_TICKERS,
  periodChanges,
  type DailyClose,
  type SectorRegion,
  type SectorRow,
} from '../lib/sectorPerf';

const TTL_MS = 6 * 60 * 60 * 1000;
const KEY = (ticker: string) => `yh_year_${ticker.toUpperCase()}`;

/** A year of daily closes for one ticker, cached 6 h. Stale cache is returned
 *  when a refresh fails; null only when there is nothing at all. */
export async function getYearCloses(ticker: string, opts: { force?: boolean } = {}): Promise<DailyClose[] | null> {
  const { db } = await import('../db/database');
  const cached = await db.apiCache.get(KEY(ticker));
  const fromCache = () => {
    try {
      return cached ? (JSON.parse(cached.data) as DailyClose[]) : null;
    } catch {
      return null;
    }
  };
  if (cached && !opts.force && Date.now() - new Date(cached.fetchedAt).getTime() < TTL_MS) return fromCache();
  if (!shouldFetch('yahoo-year', 'yahoo', { force: opts.force, maxPerMinute: 60, subKey: ticker }).allow) return fromCache();
  try {
    recordCall('yahoo-year', 'yahoo', ticker);
    const result = (await fetchYahoo(ticker, { range: '1y', interval: '1d' }))?.chart?.result?.[0];
    const ts = result?.timestamp ?? [];
    const closes = result?.indicators?.quote?.[0]?.close ?? [];
    const bars: DailyClose[] = [];
    ts.forEach((t, i) => {
      const c = closes[i];
      if (typeof c === 'number' && Number.isFinite(c)) bars.push({ t, close: c });
    });
    if (bars.length < 2) return fromCache();
    const now = new Date();
    await db.apiCache.put({
      cacheKey: KEY(ticker),
      data: JSON.stringify(bars),
      fetchedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + TTL_MS).toISOString(),
    });
    return bars;
  } catch (e) {
    console.warn('[sectors]', ticker, (e as Error).message);
    return fromCache();
  }
}

/** Every sector of a region; a sector whose series failed is left out. */
export async function loadSectors(region: SectorRegion, opts: { force?: boolean } = {}): Promise<SectorRow[]> {
  const rows = await Promise.all(
    SECTOR_KEYS.map(async (key): Promise<SectorRow | null> => {
      const ticker = SECTOR_TICKERS[region][key];
      const bars = await getYearCloses(ticker, opts);
      const p = bars ? periodChanges(bars) : null;
      return p ? { key, ticker, ...p } : null;
    }),
  );
  return rows.filter((r): r is SectorRow => r !== null);
}
