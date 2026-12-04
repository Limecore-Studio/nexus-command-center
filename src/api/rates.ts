// v1.23 (NCC#361) — interest-rate history for Finance → Markets → Rates.
//
// Every source here is free and keyless:
//   - ECB Data Portal: the deposit facility rate and the 10Y Bund yield
//     (business-daily), and Euribor 3M / 6M / 12M as **monthly averages**.
//     EMMI doesn't allow free redistribution of daily Euribor; the ECB
//     publishes the monthly average, which is what loans reset against anyway.
//   - New York Fed Markets API: the effective fed funds rate, whose rows carry
//     the FOMC target range. We show the upper bound, the number the Fed and
//     the press quote. (FRED would need an API key; this doesn't.)
//
// Native hits each host directly (CapacitorHttp has no CORS). The web build
// and the desktop ask for same-origin paths: `/ecb-api/...` and `/nyfed/...`,
// which are Vercel rewrites on the web and allow-listed routes in
// electron/marketProxy.cjs on the desktop.
//
// Parsing and the 1-month change are pure functions, tested on their own.

import { Capacitor, CapacitorHttp } from '@capacitor/core';

export interface RatePoint {
  /** `YYYY-MM-DD` (daily series) or `YYYY-MM` (monthly). Sorts chronologically. */
  date: string;
  value: number;
}

export interface RateSummary {
  value: number;
  /** Date of the latest observation, in the series' own format. */
  asOf: string;
  /** Percentage points against about a month earlier; null without enough history. */
  change1m: number | null;
  /** About a year of values, oldest first, thinned to at most SPARK_POINTS. */
  spark: number[];
}

const SPARK_POINTS = 53;

/** Same calendar day one month earlier, as `YYYY-MM-DD` (clamped to month end). */
function oneMonthBefore(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const prevMonth = m === 1 ? 12 : m - 1;
  const year = m === 1 ? y - 1 : y;
  const lastDay = new Date(year, prevMonth, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${year}-${pad(prevMonth)}-${pad(Math.min(d, lastDay))}`;
}

function thin(values: number[], max: number): number[] {
  if (values.length <= max) return values;
  const step = (values.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => values[Math.round(i * step)]);
}

/**
 * Latest value, its change over about a month, and a sparkline. A monthly
 * series compares with the previous month; a daily one with the last
 * observation on or before the same day a month earlier.
 */
export function summariseRate(points: RatePoint[]): RateSummary | null {
  const pts = points
    .filter((p) => typeof p.value === 'number' && Number.isFinite(p.value))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (pts.length === 0) return null;
  const latest = pts[pts.length - 1];
  let before: RatePoint | undefined;
  if (latest.date.length === 7) {
    before = pts[pts.length - 2];
  } else {
    const cutoff = oneMonthBefore(latest.date);
    for (let i = pts.length - 2; i >= 0; i--) {
      if (pts[i].date <= cutoff) {
        before = pts[i];
        break;
      }
    }
  }
  return {
    value: latest.value,
    asOf: latest.date,
    // Rounded to basis points so float noise doesn't print as "+0.00".
    change1m: before ? Math.round((latest.value - before.value) * 100) / 100 : null,
    spark: thin(pts.map((p) => p.value), SPARK_POINTS),
  };
}

/** ECB SDMX-JSON (`format=jsondata`): one series, observations keyed by time index. */
export function parseEcbSeries(body: unknown): RatePoint[] {
  const b = body as {
    dataSets?: Array<{ series?: Record<string, { observations?: Record<string, Array<number | null>> }> }>;
    structure?: { dimensions?: { observation?: Array<{ values?: Array<{ id?: string }> }> } };
  };
  const series = b?.dataSets?.[0]?.series;
  const times = b?.structure?.dimensions?.observation?.[0]?.values;
  if (!series || !times) return [];
  const first = series[Object.keys(series)[0]];
  const out: RatePoint[] = [];
  for (const [idx, obs] of Object.entries(first?.observations ?? {})) {
    const date = times[Number(idx)]?.id;
    const value = obs?.[0];
    if (typeof date === 'string' && typeof value === 'number' && Number.isFinite(value)) {
      out.push({ date, value });
    }
  }
  return out;
}

/** NY Fed `rates/unsecured/effr/search.json`: the target range's upper bound per day. */
export function parseNyFedUpperBound(body: unknown): RatePoint[] {
  const rows = (body as { refRates?: Array<{ effectiveDate?: string; targetRateTo?: number }> })?.refRates;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => typeof r.effectiveDate === 'string' && typeof r.targetRateTo === 'number')
    .map((r) => ({ date: r.effectiveDate as string, value: r.targetRateTo as number }));
}

const native = () => Capacitor.isNativePlatform();
const ECB_BASE = () => (native() ? 'https://data-api.ecb.europa.eu' : '/ecb-api');
const NYFED_BASE = () => (native() ? 'https://markets.newyorkfed.org' : '/nyfed');

async function getJson(url: string): Promise<unknown | null> {
  try {
    if (native()) {
      const res = await CapacitorHttp.request({
        method: 'GET',
        url,
        headers: { Accept: 'application/json' },
        connectTimeout: 10000,
        readTimeout: 10000,
      });
      if (res.status >= 400) return null;
      return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    }
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    return resp.ok ? await resp.json() : null;
  } catch {
    return null;
  }
}

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function yearAgo(now: Date): string {
  const d = new Date(now);
  d.setFullYear(d.getFullYear() - 1);
  return isoDay(d);
}

export type EcbRateKey = 'ecbDeposit' | 'bund10y' | 'euribor3m' | 'euribor6m' | 'euribor12m';

const ECB_SERIES: Record<EcbRateKey, { path: string; monthly: boolean }> = {
  ecbDeposit: { path: 'FM/B.U2.EUR.4F.KR.DFR.LEV', monthly: false },
  bund10y: { path: 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y', monthly: false },
  euribor3m: { path: 'FM/M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA', monthly: true },
  euribor6m: { path: 'FM/M.U2.EUR.RT.MM.EURIBOR6MD_.HSTA', monthly: true },
  euribor12m: { path: 'FM/M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA', monthly: true },
};

/** About a year of one ECB series, summarised. Null on any failure. */
export async function fetchEcbRate(key: EcbRateKey, now = new Date()): Promise<RateSummary | null> {
  const { path, monthly } = ECB_SERIES[key];
  const query = monthly
    ? 'format=jsondata&detail=dataonly&lastNObservations=13'
    : `format=jsondata&detail=dataonly&startPeriod=${yearAgo(now)}`;
  const body = await getJson(`${ECB_BASE()}/service/data/${path}?${query}`);
  return body ? summariseRate(parseEcbSeries(body)) : null;
}

/** About a year of the fed funds target's upper bound, summarised. Null on failure. */
export async function fetchFedFunds(now = new Date()): Promise<RateSummary | null> {
  const body = await getJson(
    `${NYFED_BASE()}/api/rates/unsecured/effr/search.json?startDate=${yearAgo(now)}&endDate=${isoDay(now)}`,
  );
  return body ? summariseRate(parseNyFedUpperBound(body)) : null;
}
