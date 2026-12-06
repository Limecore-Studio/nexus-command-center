// Upcoming earnings for held tickers. Filters to events from today forward,
// up to ~60 days. Hidden when no held ticker has anything scheduled in the
// window (which is the case for most ETFs and international stocks where
// Finnhub free returns nothing).
//
// Each row: ticker · "Reports Thu" / "in 4 days" / "today" · hour code.
// Tapping a row opens the holding detail sheet (parent owns that state).

import { useTranslation } from 'react-i18next';
import type { EarningsEvent } from '../api/stockDetail';
import { formatLocale, formatShortDate } from '../utils/formatters';
import { relativeDays } from '../utils/relativeTime';
import '../i18n/lazy/portfolio'; // fin.pfEarn.* (NCC#373, loaded with this strip)

interface Props {
  events: EarningsEvent[];
  onTapTicker?: (ticker: string) => void;
}

function daysUntil(dateStr: string): number {
  // Local midnight basis so "today" is 0, "tomorrow" is 1, regardless of TZ.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

// NCC#373: "today" / "tomorrow" / "in 9 days" came out in English for every
// language. Intl.RelativeTimeFormat words them in the app locale.
function relativeLabel(dateStr: string): string {
  const d = daysUntil(dateStr);
  if (d >= 2 && d <= 7) {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString(formatLocale(), { weekday: 'short' });
  }
  return relativeDays(d);
}

const HOUR_KEYS: Record<string, string> = { bmo: 'fin.pfEarn.bmo', amc: 'fin.pfEarn.amc', dmh: 'fin.pfEarn.dmh' };

export default function EarningsStrip({ events, onTapTicker }: Props) {
  const { t } = useTranslation();
  // Only events from today forward; sort by date asc. Limit to 5 most-imminent.
  const upcoming = events
    .filter((e) => daysUntil(e.date) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);

  if (upcoming.length === 0) return null;

  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="font-heading font-semibold text-sm min-w-0">{t('fin.pfEarn.title')}</span>
        <span className="text-[0.5625rem] uppercase tracking-wider text-text-muted flex-shrink-0">
          {t('fin.pfEarn.next', { count: upcoming.length })}
        </span>
      </div>
      <div className="space-y-1.5">
        {upcoming.map((e) => {
          const d = daysUntil(e.date);
          const imminent = d <= 2;
          return (
            <button
              key={`${e.symbol}-${e.date}`}
              onClick={() => onTapTicker?.(e.symbol)}
              className="w-full flex items-center justify-between gap-2 py-1.5 px-1 rounded-sm active:bg-surface2/50 text-start"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-medium flex-shrink-0">{e.symbol}</span>
                {e.hour && HOUR_KEYS[e.hour] && (
                  <span className="text-[0.5625rem] uppercase tracking-wider text-text-muted truncate">
                    {t(HOUR_KEYS[e.hour])}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[0.625rem] flex-shrink-0">
                <span className="text-text-muted">{formatShortDate(e.date)}</span>
                <span className={`font-medium ${imminent ? 'text-primary' : 'text-text'}`}>
                  {relativeLabel(e.date)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
