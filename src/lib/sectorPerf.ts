// v1.24 (NCC#362) — the pure half of the Sectors card: which ETF stands for
// each sector, and 1D / 1M / YTD from a year of daily closes. No I/O, so it
// tests without the network stack; api/sectors.ts does the fetching.
export const SECTOR_KEYS = [
  'tech',
  'financials',
  'health',
  'discretionary',
  'staples',
  'energy',
  'industrials',
  'materials',
  'utilities',
  'realEstate',
  'communication',
] as const;
export type SectorKey = (typeof SECTOR_KEYS)[number];
export type SectorRegion = 'us' | 'eu';
export type SectorPeriod = 'd1' | 'm1' | 'ytd';

export const SECTOR_TICKERS: Record<SectorRegion, Record<SectorKey, string>> = {
  us: {
    tech: 'XLK',
    financials: 'XLF',
    health: 'XLV',
    discretionary: 'XLY',
    staples: 'XLP',
    energy: 'XLE',
    industrials: 'XLI',
    materials: 'XLB',
    utilities: 'XLU',
    realEstate: 'XLRE',
    communication: 'XLC',
  },
  eu: {
    tech: 'EXV3.DE',
    financials: 'EXV1.DE',
    health: 'EXV4.DE',
    discretionary: 'EXH7.DE',
    staples: 'EXH3.DE',
    energy: 'EXH1.DE',
    industrials: 'EXH4.DE',
    materials: 'EXV6.DE',
    utilities: 'EXH9.DE',
    realEstate: 'EXI5.DE',
    communication: 'EXV2.DE',
  },
};

/** One daily close. `t` is Yahoo's bar time, Unix seconds. */
export interface DailyClose {
  t: number;
  close: number;
}

export interface SectorRow {
  key: SectorKey;
  ticker: string;
  /** Percent changes; null where the series is too short for the period. */
  change: Record<SectorPeriod, number | null>;
  /** Closes for the tile's sparkline, per period (oldest first). */
  spark: Record<SectorPeriod, number[]>;
}

const DAY = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const pct = (from: number, to: number) => (from > 0 ? ((to - from) / from) * 100 : null);

/** The last close on or before `day` (YYYY-MM-DD), as an index, or -1. */
function lastOnOrBefore(bars: DailyClose[], day: string): number {
  for (let i = bars.length - 1; i >= 0; i--) if (DAY(bars[i].t) <= day) return i;
  return -1;
}

/**
 * 1D, 1M and YTD changes from a year of daily closes, oldest first. Each
 * period compares the latest close with the last close at or before its start:
 * the previous session (1D), the same date a month earlier (1M), and the
 * previous year's last session (YTD). Null when the series doesn't reach back
 * that far, never a number made up from a shorter window.
 */
export function periodChanges(bars: DailyClose[]): Pick<SectorRow, 'change' | 'spark'> | null {
  if (bars.length < 2) return null;
  const lastIdx = bars.length - 1;
  const last = bars[lastIdx];
  const lastDay = DAY(last.t);

  const monthAgo = new Date(`${lastDay}T00:00:00Z`);
  monthAgo.setUTCMonth(monthAgo.getUTCMonth() - 1);
  const m1Idx = lastOnOrBefore(bars, monthAgo.toISOString().slice(0, 10));
  const ytdIdx = lastOnOrBefore(bars, `${Number(lastDay.slice(0, 4)) - 1}-12-31`);

  const closes = bars.map((b) => b.close);
  return {
    change: {
      d1: pct(bars[lastIdx - 1].close, last.close),
      m1: m1Idx >= 0 ? pct(bars[m1Idx].close, last.close) : null,
      ytd: ytdIdx >= 0 ? pct(bars[ytdIdx].close, last.close) : null,
    },
    spark: {
      d1: closes.slice(-5),
      m1: m1Idx >= 0 ? closes.slice(m1Idx) : [],
      ytd: ytdIdx >= 0 ? closes.slice(ytdIdx) : [],
    },
  };
}
