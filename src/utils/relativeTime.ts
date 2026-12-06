// NCC#373 — relative times ("5 min ago", "in 4 days", "tomorrow") from the
// platform, in the app's formatting locale. Intl.RelativeTimeFormat knows the
// grammar of every language the app ships (Finnish "4 päivän päästä", Arabic
// dual forms), which a catalogue string with a {{count}} could not, and costs
// no catalogue bytes.
import { formatLocale } from './formatters';

type Style = 'long' | 'short' | 'narrow';

/** "5 min ago", "3 h ago", "2 days ago" for a past instant in unix seconds. */
export function timeAgo(unixSeconds: number, style: Style = 'short'): string {
  const rtf = new Intl.RelativeTimeFormat(formatLocale(), { numeric: 'always', style });
  const diff = Date.now() / 1000 - unixSeconds;
  if (diff < 3600) return rtf.format(-Math.max(1, Math.round(diff / 60)), 'minute');
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  return rtf.format(-Math.round(diff / 86400), 'day');
}

/** "today", "tomorrow", "in 4 days", "2 days ago" for a day offset. */
export function relativeDays(days: number, style: Style = 'long'): string {
  return new Intl.RelativeTimeFormat(formatLocale(), { numeric: 'auto', style }).format(days, 'day');
}

/** "5 min", "2 h 10 min" as a duration, in the app locale. */
export function durationMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  const unit = (n: number, u: 'hour' | 'minute') =>
    new Intl.NumberFormat(formatLocale(), { style: 'unit', unit: u, unitDisplay: 'narrow' }).format(n);
  if (h === 0) return unit(m, 'minute');
  return m > 0 ? `${unit(h, 'hour')} ${unit(m, 'minute')}` : unit(h, 'hour');
}

/** How old cached data is — "now", "5 min ago", "2 hr. ago". It was English
 *  "5m old" in every language. Lives here rather than in formatters.ts so it
 *  loads with Portfolio, its only user, instead of at startup. */
export function formatCacheAge(minutes: number): string {
  const rtf = new Intl.RelativeTimeFormat(formatLocale(), { numeric: 'auto', style: 'short' });
  if (minutes < 1) return rtf.format(0, 'second');
  return minutes < 60 ? rtf.format(-Math.round(minutes), 'minute') : rtf.format(-Math.round(minutes / 60), 'hour');
}
