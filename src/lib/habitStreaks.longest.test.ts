import { describe, expect, it } from 'vitest';
import { computeStreak } from './habitStreaks';
import type { Habit, HabitCompletion } from '../types/habits';

// 2.0.1 — "Longest" on the habit sheet.
const habit = (createdAt: string) => ({
  id: 'h', title: 'Read', type: 'binary', frequencyKind: 'daily', createdAt, updatedAt: createdAt, syncStatus: 'synced',
}) as Habit;
const done = (...days: number[]) => days.map((d) => ({
  id: `c${d}`, habitId: 'h', date: `2026-12-${String(d).padStart(2, '0')}`, amount: 1, createdAt: '', syncStatus: 'synced',
}) as HabitCompletion);
const TODAY = new Date(2026, 11, 20, 12);

describe('longest streak', () => {
  it('is 0 for a habit never done, not 1 for the day still open', () => {
    expect(computeStreak(habit('2026-12-20'), [], TODAY)).toMatchObject({ current: 0, longest: 0 });
  });

  it('does not count today before it is done', () => {
    expect(computeStreak(habit('2026-12-17'), done(17, 18, 19), TODAY)).toMatchObject({ current: 3, longest: 3 });
    expect(computeStreak(habit('2026-12-17'), done(17, 18, 19, 20), TODAY)).toMatchObject({ current: 4, longest: 4 });
  });

  it('is never below the current one', () => {
    // Every pattern of the last ten days.
    for (let bits = 0; bits < 1024; bits++) {
      const days = Array.from({ length: 10 }, (_, i) => 11 + i).filter((_, i) => bits & (1 << i));
      const r = computeStreak(habit('2026-12-11'), done(...days), TODAY);
      expect(r.longest).toBeGreaterThanOrEqual(r.current);
      expect(r.longest).toBeLessThanOrEqual(days.length);
    }
  });
});
