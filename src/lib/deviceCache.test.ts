// NCC#598: old API counters and cached prices leave the device, the last known
// prices of what is still held stay.
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/database';
import { cleanDeviceCache } from './deviceCache';
import type { PortfolioHolding, WatchlistItem } from '../types/finance';

const NOW = new Date(2027, 0, 2, 12);
const DAY = 24 * 60 * 60 * 1000;
const row = (cacheKey: string, daysAgo: number, now = NOW) => {
  const at = new Date(now.getTime() - daysAgo * DAY).toISOString();
  return { cacheKey, data: '{}', fetchedAt: at, expiresAt: at };
};
const stored = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).sort();
const keys = async () => (await db.apiCache.toCollection().primaryKeys()).sort();

beforeEach(async () => {
  localStorage.clear();
  await Promise.all([db.apiCache.clear(), db.portfolioHoldings.clear(), db.watchlistItems.clear()]);
});

describe('cleanDeviceCache', () => {
  it('removes the call counters of earlier days and nothing else', async () => {
    localStorage.setItem('apibudget_yahoo_2026-11-30', '12');
    localStorage.setItem('apibudget_finnhub_2027-01-01', '3');
    localStorage.setItem('apibudget_yahoo_2027-01-02', '7');
    localStorage.setItem('limecore_lang', 'fi');
    await cleanDeviceCache(NOW);
    expect(stored()).toEqual(['apibudget_yahoo_2027-01-02', 'limecore_lang', 'nexus.cacheCleaned.v1']);
  });

  it('removes prices nobody refreshed for a month, except the last known ones still in use', async () => {
    await db.portfolioHoldings.bulkPut([
      { id: '1', ticker: 'dead.us', assetType: 'stock' },
      { id: '2', ticker: 'solana', assetType: 'crypto' },
    ] as PortfolioHolding[]);
    await db.watchlistItems.put({ id: '3', ticker: 'bitcoin', assetType: 'crypto' } as WatchlistItem);
    await db.apiCache.bulkPut([
      row('yahoo_AAPL', 0), row('yahoo_RECENT', 20), row('yahoo_SOLD', 60), row('yh_metric_SOLD', 60),
      row('yahoo_DEAD.US', 300), row('fx_usd_anchor', 300),
      row('coingecko_v2_bitcoin,solana', 300), row('coingecko_v2_dogecoin,solana', 300),
    ]);
    await cleanDeviceCache(NOW);
    expect(await keys()).toEqual(
      ['coingecko_v2_bitcoin,solana', 'fx_usd_anchor', 'yahoo_AAPL', 'yahoo_DEAD.US', 'yahoo_RECENT'].sort(),
    );
  });

  it('keeps everything on a device that has been offline for months', async () => {
    await db.apiCache.bulkPut([row('yahoo_SPY', 120), row('market_news_general', 121)]);
    await cleanDeviceCache(NOW);
    expect(await keys()).toEqual(['market_news_general', 'yahoo_SPY']);
  });

  it('runs once a day', async () => {
    await cleanDeviceCache(NOW);
    localStorage.setItem('apibudget_yahoo_2026-11-30', '12');
    await cleanDeviceCache(NOW);
    expect(stored()).toContain('apibudget_yahoo_2026-11-30');
    await cleanDeviceCache(new Date(NOW.getTime() + DAY));
    expect(stored()).not.toContain('apibudget_yahoo_2026-11-30');
  });
});
