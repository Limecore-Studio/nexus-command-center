// NCC#373 — shared on-demand copy for components that only lazy screens use
// (cash-flow forecast, heatmap, donut, news, share dialog, AI summary), plus
// the relative-time helpers those screens share. They live in this module,
// not a utils file of their own, so the build makes one shared chunk instead
// of two: every lazy chunk is a filename in the startup preload map.
import { registerLazyStrings } from '../lazyStrings';
import STRINGS from './ui.json';
import { formatLocale } from '../../utils/formatters';

registerLazyStrings(STRINGS);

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

/** How old cached data is — "now", "5 min ago", "2 hr. ago". It was English
 *  "5m old" in every language. Lives here rather than in formatters.ts so it
 *  loads with Portfolio, its only user, instead of at startup. */
export function formatCacheAge(minutes: number): string {
  const rtf = new Intl.RelativeTimeFormat(formatLocale(), { numeric: 'auto', style: 'short' });
  if (minutes < 1) return rtf.format(0, 'second');
  return minutes < 60 ? rtf.format(-Math.round(minutes), 'minute') : rtf.format(-Math.round(minutes / 60), 'hour');
}
