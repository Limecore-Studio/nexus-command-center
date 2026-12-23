import { describe, expect, it } from 'vitest';
import { bucketHabitsByWeek } from './crossDomainSignals';
import type { Habit, HabitCompletion } from '../types/habits';

// 2.0.1 — "Habits kept" and the Habits score of a week.
const MONDAY = new Date(2026, 11, 14);
const WEDNESDAY = new Date(2026, 11, 16, 12);
const habit = (over: Partial<Habit> = {}) => ({
  id: 'h', title: 'Read', type: 'binary', frequencyKind: 'daily',
  createdAt: new Date(2026, 10, 1, 12).toISOString(), updatedAt: '', syncStatus: 'synced', ...over,
}) as Habit;
const log = (day: number, amount = 1) => ({ id: `c${day}`, habitId: 'h', date: `2026-12-${day}`, amount, createdAt: '', syncStatus: 'synced' }) as HabitCompletion;
const week = (h: Habit, c: HabitCompletion[], now = WEDNESDAY) => bucketHabitsByWeek([h], c, [MONDAY], now)[0];

describe('bucketHabitsByWeek', () => {
  it('leaves out the days still to come, and today until it is done', () => {
    expect(week(habit(), [log(14), log(15)])).toMatchObject({ eligibleCount: 2, hitCount: 2 });
    expect(week(habit(), [log(14), log(16)])).toMatchObject({ eligibleCount: 3, hitCount: 2 });
  });

  it('counts all seven days of a finished week', () => {
    expect(week(habit(), [log(14)], new Date(2026, 11, 22))).toMatchObject({ eligibleCount: 7, hitCount: 1 });
  });

  it('counts the day the habit was made', () => {
    const made = habit({ createdAt: new Date(2026, 11, 15, 20).toISOString() });
    expect(week(made, [log(15)])).toMatchObject({ eligibleCount: 1, hitCount: 1 });
  });

  it('uses a target below one as it is', () => {
    const water = habit({ type: 'quantified', targetAmount: 0.5 });
    expect(week(water, [log(14, 0.5)])).toMatchObject({ hitCount: 1 });
  });
});
