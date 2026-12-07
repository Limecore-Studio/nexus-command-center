import { describe, it, expect } from 'vitest';
import { ECONOMIC_CALENDAR, upcomingEvents } from './economicCalendar';

// NCC#366: the hand-kept calendar ran out on 2026-12-17 and Markets showed
// "No upcoming events" until someone noticed. This fails ~2 months before it
// can happen again. It is deliberately a failing test, not a warning: a
// warning in CI output goes unread, and the fix is a few minutes of copying
// dates from the official calendars listed in economicCalendar.ts.
const RUNWAY_DAYS = 60;

describe('economic calendar', () => {
  it(`has events at least ${RUNWAY_DAYS} days ahead`, () => {
    const dates = ECONOMIC_CALENDAR.map((e) => e.date).sort();
    const last = dates[dates.length - 1];
    const days = (Date.parse(`${last}T00:00:00Z`) - Date.now()) / 86_400_000;
    expect(
      days,
      `The last event is ${last}. Add the next year's dates from the official calendars (see the header of src/data/economicCalendar.ts).`,
    ).toBeGreaterThanOrEqual(RUNWAY_DAYS);
  });

  it('lists real dates in order, without duplicates', () => {
    const dates = ECONOMIC_CALENDAR.map((e) => e.date);
    for (const d of dates) {
      expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10)).toBe(d);
    }
    expect([...dates].sort()).toEqual(dates);
    const keys = ECONOMIC_CALENDAR.map((e) => `${e.date} ${e.label}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('covers the turn of the year (NCC#366)', () => {
    const next = upcomingEvents(3, new Date(2026, 11, 18, 12).getTime());
    expect(next.map((e) => e.date)).toEqual(['2027-01-06', '2027-01-08', '2027-01-13']);
  });
});
