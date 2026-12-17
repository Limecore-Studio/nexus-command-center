import { describe, expect, it } from 'vitest';
import { SAMSUNG_HEALTH, localDayKey, stepsByDay, type StepsRecordLike } from './stepSources';

const PHONE = 'android'; // Health Connect's own phone-sensor count
const FIT = 'com.google.android.apps.fitness';

/** A record at local `day` `hour`:00 from `origin`. */
const rec = (day: string, hour: number, count: number, origin?: string): StepsRecordLike => {
  const [y, m, d] = day.split('-').map(Number);
  return {
    startTime: new Date(y, m - 1, d, hour).toISOString(),
    count,
    ...(origin ? { metadata: { dataOrigin: origin } } : {}),
  };
};

describe('stepsByDay (NCC#443): one source per day, never a sum', () => {
  it('takes Samsung Health over the phone sensor on the S24 case (not 13k)', () => {
    const out = stepsByDay([
      rec('2026-12-15', 8, 3000, SAMSUNG_HEALTH),
      rec('2026-12-15', 17, 4500, SAMSUNG_HEALTH),
      rec('2026-12-15', 9, 2500, PHONE),
      rec('2026-12-15', 18, 3000, PHONE),
    ]);
    expect(out.get('2026-12-15')).toBe(7500);
  });

  it('takes Samsung Health even when another source counted more', () => {
    const out = stepsByDay([rec('2026-12-15', 8, 5000, SAMSUNG_HEALTH), rec('2026-12-15', 8, 9000, PHONE)]);
    expect(out.get('2026-12-15')).toBe(5000);
  });

  it('without Samsung Health that day, takes the single largest source', () => {
    const out = stepsByDay([
      rec('2026-12-15', 8, 4000, PHONE),
      rec('2026-12-15', 12, 2000, PHONE),
      rec('2026-12-15', 9, 5500, FIT),
    ]);
    expect(out.get('2026-12-15')).toBe(6000);
  });

  it('chooses per day: Samsung one day, the largest other source the next', () => {
    const out = stepsByDay([
      rec('2026-12-14', 10, 7000, SAMSUNG_HEALTH),
      rec('2026-12-14', 10, 8000, PHONE),
      rec('2026-12-15', 10, 3000, PHONE),
      rec('2026-12-15', 11, 2000, FIT),
    ]);
    expect(out.get('2026-12-14')).toBe(7000);
    expect(out.get('2026-12-15')).toBe(3000);
  });

  it('puts a record in the local day it starts in', () => {
    const late = rec('2026-12-15', 23, 400, PHONE);
    const early = rec('2026-12-16', 0, 300, PHONE);
    const out = stepsByDay([late, early]);
    expect(out.get(localDayKey(new Date(late.startTime)))).toBe(400);
    expect(out.get(localDayKey(new Date(early.startTime)))).toBe(300);
  });

  it('skips zero, negative and malformed records, and treats a missing origin as one source', () => {
    const out = stepsByDay([
      rec('2026-12-15', 8, 0, SAMSUNG_HEALTH),
      rec('2026-12-15', 8, -5, PHONE),
      { startTime: 'not a date', count: 100 },
      rec('2026-12-15', 9, 1200),
      rec('2026-12-15', 10, 800),
    ]);
    expect(out.get('2026-12-15')).toBe(2000);
    expect(out.size).toBe(1);
  });
});
