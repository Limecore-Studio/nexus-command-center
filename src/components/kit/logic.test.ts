import { describe, expect, it } from 'vitest';
import {
  addDays, fieldDate, filterOptions, firstError, isDirty, monthGrid, moveIndex,
  needsSearch, quickDates, resolveVariant, stepValue, weekStartFor, withinBounds,
} from './logic';

describe('kit logic (v1.24 polish, same rules as StudyDesk and LimeLog)', () => {
  it('searches pickers above ten options, by every word, ignoring case and accents', () => {
    expect(needsSearch(Array(10))).toBe(false);
    expect(needsSearch(Array(11))).toBe(true);
    const opts = [{ label: 'Säästötili' }, { label: 'Checking account' }, { label: 'Savings account' }];
    expect(filterOptions(opts, 'saasto')).toEqual([opts[0]]);
    expect(filterOptions(opts, 'ACC sav')).toEqual([opts[2]]);
    expect(filterOptions(opts, '  ')).toBe(opts);
  });

  it('moves through a menu, wrapping and skipping disabled items', () => {
    const items = [{}, { disabled: true }, {}];
    expect(moveIndex(items, -1, 'ArrowDown')).toBe(0);
    expect(moveIndex(items, 0, 'ArrowDown')).toBe(2);
    expect(moveIndex(items, 2, 'ArrowDown')).toBe(0);
    expect(moveIndex(items, 0, 'ArrowUp')).toBe(2);
    expect(moveIndex(items, 2, 'Home')).toBe(0);
    expect(moveIndex(items, 0, 'x')).toBe(0);
    expect(moveIndex([{ disabled: true }], 0, 'ArrowDown')).toBe(0);
  });

  it('offers today, tomorrow and next week, across a month end', () => {
    expect(quickDates('2026-12-31').map((q) => q.value)).toEqual(['2026-12-31', '2027-01-01', '2027-01-07']);
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30'); // over a DST change
  });

  it('shows the year only when it is not this year', () => {
    const now = new Date(2026, 11, 11);
    expect(fieldDate('2026-12-18', 'en-GB', now)).not.toMatch(/2026/);
    expect(fieldDate('2027-12-18', 'en-GB', now)).toMatch(/2027/);
    expect(fieldDate('', 'en-GB', now)).toBe('');
  });

  it('knows when a form changed', () => {
    expect(isDirty({ a: 1, b: undefined }, { a: 1 })).toBe(false);
    expect(isDirty({ a: 1 }, { a: 2 })).toBe(true);
    expect(isDirty({ tags: ['x'] }, { tags: ['x'] })).toBe(false);
  });

  it('clamps a stepper and reports its bounds', () => {
    expect(stepValue(5, 1, 0, 5)).toEqual({ value: 5, atMin: false, atMax: true });
    expect(stepValue(0, -1, 0, 5)).toEqual({ value: 0, atMin: true, atMax: false });
  });

  it('finds the first error in field order', () => {
    expect(firstError({ b: 'x', a: 'y' }, ['a', 'b'])).toBe('a');
    expect(firstError({ a: '' })).toBeNull();
  });

  it('picks a container by tier', () => {
    expect(resolveVariant('auto', 'phone')).toBe('sheet');
    expect(resolveVariant('auto', 'desktop')).toBe('dialog');
    expect(resolveVariant('side', 'phone')).toBe('sheet');
    expect(resolveVariant('side', 'tablet')).toBe('side');
    expect(resolveVariant('full', 'phone')).toBe('full');
  });

  it('builds whole weeks for a month from the locale week start', () => {
    expect(weekStartFor('fi')).toBe(1);
    expect(weekStartFor('en-US')).toBe(0);
    const g = monthGrid(2026, 11, 1); // December 2026 starts on a Tuesday
    expect(g.length % 7).toBe(0);
    expect(g[0]).toEqual({ iso: '2026-11-30', day: 30, inMonth: false });
    expect(g[1].iso).toBe('2026-12-01');
    expect(g.filter((c) => c.inMonth)).toHaveLength(31);
  });

  it('keeps dates within bounds', () => {
    expect(withinBounds('2026-12-11', '2026-12-01', '2026-12-31')).toBe(true);
    expect(withinBounds('2027-01-01', undefined, '2026-12-31')).toBe(false);
  });
});
