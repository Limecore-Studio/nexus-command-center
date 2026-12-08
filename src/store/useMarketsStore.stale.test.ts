import { describe, it, expect, vi, beforeEach } from 'vitest';

// NCC#411: a refresh in which every quote is a cache fallback (Yahoo 429,
// offline) must not read as live. It used to set lastFetched = now and
// stale = false, so the header said "Updated just now" over yesterday's
// prices, and the FRESH_MS gate then skipped the next refresh.

const h = vi.hoisted(() => ({ staleQuotes: true, liveRates: false }));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false },
  CapacitorHttp: { request: vi.fn() },
}));

vi.mock('../api/yahoo', () => ({
  getYahooQuote: vi.fn(async () => ({
    quote: { c: 100, d: -1, dp: -1, h: 0, l: 0, o: 0, pc: 101, t: 0 },
    currency: 'USD',
    ageMinutes: h.staleQuotes ? 900 : 0,
    cached: h.staleQuotes,
    stale: h.staleQuotes,
  })),
  getYahooSparkline: vi.fn(async () => [1, 2, 3]),
  getYahooHistory: vi.fn(async () => null),
}));

vi.mock('../api/rates', async (orig) => {
  const real = await orig<typeof import('../api/rates')>();
  const summary = { value: 2, change1m: 0, spark: [], asOf: '2026-12-01' };
  return {
    ...real,
    fetchEcbRate: vi.fn(async () => (h.liveRates ? summary : null)),
    fetchFedFunds: vi.fn(async () => (h.liveRates ? summary : null)),
  };
});

const { useMarketsStore } = await import('./useMarketsStore');

beforeEach(() => {
  useMarketsStore.setState({ lastFetched: null, stale: false, isLoading: false, indices: [] });
});

describe('markets refresh served from cache (NCC#411)', () => {
  it('only cached quotes: rows still show, but the refresh is stale and not timestamped', async () => {
    h.staleQuotes = true;
    h.liveRates = false;
    await useMarketsStore.getState().fetchMarkets({ force: true });
    const s = useMarketsStore.getState();
    expect(s.indices.length).toBeGreaterThan(0);
    expect(s.stale).toBe(true);
    expect(s.lastFetched).toBeNull();
  });

  it('keeps the last live time and lets the next refresh run', async () => {
    h.staleQuotes = true;
    h.liveRates = false;
    const earlier = Date.now() - 60 * 60 * 1000;
    useMarketsStore.setState({ lastFetched: earlier });
    await useMarketsStore.getState().fetchMarkets({ force: true });
    expect(useMarketsStore.getState().lastFetched).toBe(earlier);

    // Not forced: the gate must not treat the failed refresh as fresh.
    h.staleQuotes = false;
    await useMarketsStore.getState().fetchMarkets();
    const s = useMarketsStore.getState();
    expect(s.stale).toBe(false);
    expect(s.lastFetched).toBeGreaterThan(earlier);
  });

  it('a live ECB / Fed rate makes the refresh live even when quotes are cached', async () => {
    h.staleQuotes = true;
    h.liveRates = true;
    await useMarketsStore.getState().fetchMarkets({ force: true });
    const s = useMarketsStore.getState();
    expect(s.stale).toBe(false);
    expect(s.lastFetched).not.toBeNull();
  });
});
