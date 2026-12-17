// v1.24 (NCC#362) — sector 1D / 1M / YTD from a year of daily closes.
import { describe, it, expect } from 'vitest';
import { periodChanges, SECTOR_KEYS, SECTOR_TICKERS, type DailyClose } from '../lib/sectorPerf';

// A US session opens at 14:30 UTC, so the bar's UTC date is its trading date.
const bar = (day: string, close: number): DailyClose => ({ t: Date.parse(`${day}T14:30:00Z`) / 1000, close });

describe('periodChanges', () => {
  const bars = [
    bar('2025-12-30', 95),
    bar('2025-12-31', 100), // last session of the previous year → YTD base
    bar('2026-01-02', 101),
    bar('2026-11-06', 110), // on or before 12-08 minus a month → 1M base (11-08 is a Sunday)
    bar('2026-11-09', 111),
    bar('2026-12-07', 120), // previous session → 1D base
    bar('2026-12-08', 126),
  ];

  it('compares the latest close with each period\'s base', () => {
    const p = periodChanges(bars)!;
    expect(p.change.d1).toBeCloseTo(5, 10); // 120 → 126
    expect(p.change.m1).toBeCloseTo(((126 - 110) / 110) * 100, 10);
    expect(p.change.ytd).toBeCloseTo(26, 10); // 100 → 126
  });

  it('sparklines start at each period\'s base', () => {
    const p = periodChanges(bars)!;
    expect(p.spark.ytd[0]).toBe(100);
    expect(p.spark.m1[0]).toBe(110);
    expect(p.spark.d1[p.spark.d1.length - 1]).toBe(126);
  });

  it('early January: YTD runs from the last close of December', () => {
    const p = periodChanges([bar('2026-12-30', 90), bar('2026-12-31', 100), bar('2027-01-04', 103)])!;
    expect(p.change.ytd).toBeCloseTo(3, 10);
    expect(p.change.d1).toBeCloseTo(3, 10);
  });

  it('a series too short for a period gives null, not a shorter-window number', () => {
    const p = periodChanges([bar('2026-12-01', 100), bar('2026-12-08', 110)])!;
    expect(p.change.d1).toBeCloseTo(10, 10);
    expect(p.change.m1).toBeNull();
    expect(p.change.ytd).toBeNull();
    expect(p.spark.ytd).toEqual([]);
  });

  it('fewer than two closes: nothing to compare', () => {
    expect(periodChanges([bar('2026-12-08', 1)])).toBeNull();
    expect(periodChanges([])).toBeNull();
  });
});

describe('ticker table', () => {
  it('every sector has a ticker in both regions, and none repeats', () => {
    for (const region of ['us', 'eu'] as const) {
      const tickers = SECTOR_KEYS.map((k) => SECTOR_TICKERS[region][k]);
      expect(tickers.every(Boolean)).toBe(true);
      expect(new Set(tickers).size).toBe(SECTOR_KEYS.length);
    }
  });
});
