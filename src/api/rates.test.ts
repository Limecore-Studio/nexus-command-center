// v1.23 (NCC#361) — rate parsing and the 1-month change. Fixtures follow the
// shapes the ECB Data Portal (jsondata, detail=dataonly) and the New York Fed
// (effr/search.json) returned on 2026-12-03.
import { describe, it, expect } from 'vitest';
import { parseEcbSeries, parseNyFedUpperBound, summariseRate } from './rates';

const ecb = (periods: string[], values: Array<number | null>) => ({
  dataSets: [{ series: { '0:0:0:0:0:0:0': { observations: Object.fromEntries(values.map((v, i) => [String(i), [v]])) } } }],
  structure: { dimensions: { observation: [{ id: 'TIME_PERIOD', values: periods.map((id) => ({ id, name: id })) }] } },
});

describe('parseEcbSeries', () => {
  it('pairs each observation with its time period', () => {
    expect(parseEcbSeries(ecb(['2026-10', '2026-11'], [2.6346818, 2.7874762]))).toEqual([
      { date: '2026-10', value: 2.6346818 },
      { date: '2026-11', value: 2.7874762 },
    ]);
  });

  it('drops nulls and survives junk', () => {
    expect(parseEcbSeries(ecb(['2026-12-01', '2026-12-02'], [null, 2.1]))).toEqual([{ date: '2026-12-02', value: 2.1 }]);
    expect(parseEcbSeries(null)).toEqual([]);
    expect(parseEcbSeries({ dataSets: [] })).toEqual([]);
    expect(parseEcbSeries('<html>503</html>')).toEqual([]);
  });
});

describe('parseNyFedUpperBound', () => {
  it('reads the target range upper bound per day', () => {
    const body = {
      refRates: [
        { effectiveDate: '2026-12-02', type: 'EFFR', percentRate: 3.89, targetRateFrom: 3.75, targetRateTo: 4.0 },
        { effectiveDate: '2026-12-01', type: 'EFFR', percentRate: 3.89, targetRateFrom: 3.75, targetRateTo: 4.0 },
        { effectiveDate: '2026-11-30', type: 'EFFR' },
      ],
    };
    expect(parseNyFedUpperBound(body)).toEqual([
      { date: '2026-12-02', value: 4.0 },
      { date: '2026-12-01', value: 4.0 },
    ]);
    expect(parseNyFedUpperBound({})).toEqual([]);
  });
});

describe('summariseRate', () => {
  it('monthly: compares with the previous month', () => {
    const s = summariseRate([
      { date: '2026-11', value: 3.3139048 },
      { date: '2026-10', value: 3.2385909 },
    ]);
    expect(s).toMatchObject({ value: 3.3139048, asOf: '2026-11', change1m: 0.08 });
    expect(s?.spark).toEqual([3.2385909, 3.3139048]);
  });

  it('daily: compares with the last value on or before the same day a month earlier', () => {
    const s = summariseRate([
      { date: '2026-10-30', value: 4.25 },
      { date: '2026-11-03', value: 4.0 }, // after the cutoff 2026-11-02: not used
      { date: '2026-12-02', value: 4.0 },
    ]);
    expect(s?.change1m).toBe(-0.25);
  });

  it('clamps the cutoff to month end (31 Mar → 28 Feb)', () => {
    const s = summariseRate([
      { date: '2027-02-28', value: 2 },
      { date: '2027-03-01', value: 9 },
      { date: '2027-03-31', value: 2.5 },
    ]);
    expect(s?.change1m).toBe(0.5);
  });

  it('a step-change policy rate reads 0 when nothing moved', () => {
    const pts = Array.from({ length: 40 }, (_, i) => ({ date: `2026-${i < 20 ? '10' : '11'}-${String((i % 20) + 1).padStart(2, '0')}`, value: 2 }));
    expect(summariseRate(pts)?.change1m).toBe(0);
  });

  it('no change without enough history, null for nothing', () => {
    expect(summariseRate([{ date: '2026-12-02', value: 4 }])?.change1m).toBeNull();
    expect(summariseRate([])).toBeNull();
  });

  it('thins a year of daily points to at most 53 for the sparkline, keeping both ends', () => {
    const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const s = summariseRate(Array.from({ length: 257 }, (_, i) => ({ date: day(i), value: i })));
    expect(s?.spark.length).toBe(53);
    expect(s?.spark[0]).toBe(0);
    expect(s?.spark[52]).toBe(256);
  });
});
