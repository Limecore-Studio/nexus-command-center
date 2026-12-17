import { describe, expect, it } from 'vitest';
import { SAMSUNG_HEALTH, localDayKey, caloriesByDay, stepsByDay, type HealthRecordLike } from './healthSources';

const PHONE = 'android'; // Health Connect's own phone-sensor count
const FIT = 'com.google.android.apps.fitness';

/** A record at local `day` `hour`:00 from `origin`. */
const rec = (day: string, hour: number, count: number, origin?: string): HealthRecordLike => {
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

/** A calorie record (patched plugin shape) at local `day` `hour`:00. */
const kcal = (day: string, hour: number, value: unknown, origin: string): HealthRecordLike => {
  const [y, m, d] = day.split('-').map(Number);
  return { startTime: new Date(y, m - 1, d, hour).toISOString(), kcal: value as number, metadata: { dataOrigin: origin } };
};

describe('caloriesByDay (NCC#443): the steps rule for calories', () => {
  it('takes Samsung Health, never the sum of Samsung and the phone', () => {
    const out = caloriesByDay([
      kcal('2026-12-15', 8, 1200, SAMSUNG_HEALTH),
      kcal('2026-12-15', 18, 900.5, SAMSUNG_HEALTH),
      kcal('2026-12-15', 9, 1800, PHONE),
    ]);
    expect(out?.get('2026-12-15')).toBe(2100.5);
  });

  it('without Samsung Health, takes the single largest source', () => {
    const out = caloriesByDay([kcal('2026-12-15', 8, 400, PHONE), kcal('2026-12-15', 9, 650, FIT)]);
    expect(out?.get('2026-12-15')).toBe(650);
  });

  it('is null when any record has no numeric kcal (plugin patch missing)', () => {
    const unpatched = 'ActiveCaloriesBurnedRecord(startTime=…)' as unknown as HealthRecordLike;
    expect(caloriesByDay([kcal('2026-12-15', 8, 500, PHONE), unpatched])).toBeNull();
    expect(caloriesByDay([kcal('2026-12-15', 8, 'NaN', PHONE)])).toBeNull();
    expect(caloriesByDay([{ startTime: new Date().toISOString(), metadata: { dataOrigin: PHONE } }])).toBeNull();
  });

  it('no records is an empty day, not null', () => {
    expect(caloriesByDay([])?.size).toBe(0);
  });
});
