// NCC#598: API call counters and cached prices were only ever added to. Once a
// day this removes the counters of earlier days and the cached rows nobody has
// refreshed for a month, such as the prices of a ticker removed long ago.
import { db } from '../db/database';
import { localDateKey } from '../utils/formatters';

const LAST_KEY = 'nexus.cacheCleaned.v1';
const COUNTER = /^apibudget_.+_(\d{4}-\d{2}-\d{2})$/;
const KEEP_EXPIRED_MS = 30 * 24 * 60 * 60 * 1000;

/** An expired row is not useless: offline, or when a provider fails, the last
 *  known price and exchange rates are what the app shows. Those rows stay for
 *  everything still held or watched, however old they are. */
async function lastKnownKeys(): Promise<Set<string>> {
  const items = [...(await db.portfolioHoldings.toArray()), ...(await db.watchlistItems.toArray())];
  const keys = new Set(['fx_usd_anchor']);
  for (const { ticker, assetType } of items) {
    if (assetType === 'crypto') continue;
    keys.add(`finnhub_${ticker.toUpperCase()}`);
    keys.add(`yahoo_${ticker.toUpperCase()}`);
  }
  // Coins are cached as one row for the whole list (api/coingecko.ts).
  const coins = new Set(items.filter((i) => i.assetType === 'crypto').map((i) => i.ticker));
  keys.add(`coingecko_v2_${[...coins].sort().join(',')}`);
  return keys;
}

export async function cleanDeviceCache(now = new Date()): Promise<void> {
  const today = localDateKey(now);
  if (localStorage.getItem(LAST_KEY) === today) return;

  const counters = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
  for (const key of counters) {
    const day = COUNTER.exec(key)?.[1];
    if (day && day !== today) localStorage.removeItem(key);
  }

  const rows = await db.apiCache.toArray();
  // A month counted from the last time anything was fetched, not from today: a
  // device that has been offline for weeks keeps what it has.
  const lastFetch = rows.reduce((max, r) => (r.fetchedAt > max ? r.fetchedAt : max), '');
  const from = Math.min(now.getTime(), Date.parse(lastFetch));
  const keep = await lastKnownKeys();
  const old = rows.filter((r) => !keep.has(r.cacheKey) && from - Date.parse(r.expiresAt) > KEEP_EXPIRED_MS);
  await db.apiCache.bulkDelete(old.map((r) => r.cacheKey));

  localStorage.setItem(LAST_KEY, today);
}
