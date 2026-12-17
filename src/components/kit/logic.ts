// v1.24 polish kit — the decisions the kit's components make, kept free of
// React so they run in Node tests (vitest has no DOM here). The API is shared
// with StudyDesk and LimeLog (Limecore notes: v124-polish-kit-api.md); this
// module mirrors StudyDesk's src/lib/kit/logic.js, in NCC's date helpers.

import { localDateKey, parseDateLocal } from '../../utils/formatters';
import type { ShellTier } from '../../lib/useShell';

export interface Option<V = string> {
  value: V;
  label: string;
  /** A colour for the option's leading dot (a course, an account). */
  mark?: string;
}

/** Design pass 2 (B2): a picker with more than ten options gets a search field. */
export const SEARCH_ABOVE = 10;
export const needsSearch = (options: readonly unknown[] | undefined) => (options?.length ?? 0) > SEARCH_ABOVE;

/** Options whose label contains every word of `query`, ignoring case and accents. */
export function filterOptions<T extends { label: string }>(options: T[], query: string): T[] {
  const fold = (s: string) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return options;
  return options.filter((o) => {
    const l = fold(o.label);
    return words.every((w) => l.includes(w));
  });
}

/**
 * Keyboard movement through a menu or list: ArrowUp/ArrowDown wrap,
 * Home/End jump, disabled items are skipped. Returns the new index, or
 * `current` when the key is not a movement key or nothing is enabled.
 */
export function moveIndex(items: readonly { disabled?: boolean }[], current: number, key: string): number {
  const n = items.length;
  const enabled = (i: number) => i >= 0 && i < n && !items[i]?.disabled;
  if (!n || !items.some((_, i) => enabled(i))) return current;
  const scan = (from: number, step: number) => {
    for (let k = 0, i = from; k < n; k++, i = (i + step + n) % n) if (enabled(i)) return i;
    return current;
  };
  if (key === 'ArrowDown') return scan(current < 0 ? 0 : (current + 1) % n, 1);
  if (key === 'ArrowUp') return scan(current < 0 ? n - 1 : (current - 1 + n) % n, -1);
  if (key === 'Home') return scan(0, 1);
  if (key === 'End') return scan(n - 1, -1);
  return current;
}

export function addDays(iso: string, days: number): string {
  const d = parseDateLocal(iso);
  d.setDate(d.getDate() + days);
  return localDateKey(d);
}

/** The quick chips above a date grid: today, tomorrow, a week from today. */
export function quickDates(today: string = localDateKey(new Date())) {
  return [
    { id: 'today', value: today },
    { id: 'tomorrow', value: addDays(today, 1) },
    { id: 'nextWeek', value: addDays(today, 7) },
  ] as const;
}

/**
 * A date field's value (B2): weekday, day and month, with the year only when
 * it is not this year. "Fri, 18 Dec" / "pe 18. jouluk." / "Fri, 18 Dec 2027".
 */
export function fieldDate(iso: string, locale: string, now: Date = new Date()): string {
  if (!iso) return '';
  const d = parseDateLocal(iso);
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(locale, opts);
}

/** True when a form's values differ from what it opened with. */
export function isDirty(initial: unknown, current: unknown): boolean {
  const norm = (v: unknown) => JSON.stringify(v ?? null, (_, x) => (x === undefined ? null : x));
  if (initial === current) return false;
  if (!initial || !current || typeof initial !== 'object' || typeof current !== 'object') return norm(initial) !== norm(current);
  const a = initial as Record<string, unknown>;
  const b = current as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (norm(a[k]) !== norm(b[k])) return true;
  return false;
}

/** A stepper's next value, clamped; also whether each button is at its bound. */
export function stepValue(value: number, delta: number, min = -Infinity, max = Infinity) {
  const v = Math.min(max, Math.max(min, (Number(value) || 0) + delta));
  return { value: v, atMin: v <= min, atMax: v >= max };
}

/** The first key in `order` with an error message, for "focus the first error". */
export function firstError(errors: Record<string, string | undefined | null> | undefined, order: string[] = Object.keys(errors ?? {})): string | null {
  return order.find((k) => errors?.[k]) ?? null;
}

export type SheetVariant = 'auto' | 'sheet' | 'full' | 'dialog' | 'side' | 'popover';

/** The container a Sheet uses: a bottom sheet on the phone, a centred dialog
 *  wider up; a dialog or side sheet asked for on the phone is a sheet. */
export function resolveVariant(variant: SheetVariant | undefined, tier: ShellTier): Exclude<SheetVariant, 'auto'> {
  if (variant === 'popover') return variant;
  if (variant && variant !== 'auto') return tier === 'phone' && (variant === 'dialog' || variant === 'side') ? 'sheet' : variant;
  return tier === 'phone' ? 'sheet' : 'dialog';
}

/** The first day of the week for a locale, 0 = Sunday (as Date.getDay()).
 *  Intl's weekInfo where the engine has it; Monday otherwise, except the
 *  regions that start on Sunday or Saturday. */
export function weekStartFor(locale: string): number {
  try {
    const loc = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const info = loc.getWeekInfo?.() ?? loc.weekInfo;
    if (info?.firstDay) return info.firstDay % 7;
    const region = loc.maximize().region ?? '';
    if (['US', 'CA', 'MX', 'BR', 'JP', 'IN', 'IL', 'PH', 'ID', 'ZA', 'KR', 'TW', 'HK'].includes(region)) return 0;
    if (['EG', 'SA', 'AE', 'IQ', 'JO', 'KW', 'QA', 'SY', 'OM', 'BH', 'DZ', 'LY', 'SD'].includes(region)) return 6;
  } catch { /* an odd locale tag: Monday */ }
  return 1;
}

/** Whole weeks covering a month, starting on `weekStart` (0 = Sunday). */
export function monthGrid(year: number, month: number, weekStart: number): { iso: string; day: number; inMonth: boolean }[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const total = Math.ceil((lead + days) / 7) * 7;
  const out = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(year, month, 1 - lead + i);
    out.push({ iso: localDateKey(d), day: d.getDate(), inMonth: d.getMonth() === month });
  }
  return out;
}

/** True when `iso` is inside the optional [min, max] (YYYY-MM-DD compares as text). */
export function withinBounds(iso: string, min?: string, max?: string): boolean {
  return (!min || iso >= min) && (!max || iso <= max);
}
