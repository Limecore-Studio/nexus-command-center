// Economic calendar — v1.4 Markets segment.
//
// Hardcoded macro-event schedule. The Markets tab shows the next few upcoming
// events with a days-until countdown badge. No network call — these dates are
// published a year+ in advance by the ECB / Fed / Eurostat / BLS.
//
// SOURCES. Take every date from these official calendars; never estimate one
// from a pattern ("first Friday"), because they have exceptions:
//   ECB GC monetary policy meetings (the decision is Day 2):
//     https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html
//   FOMC meetings (the decision is the last day):
//     https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm
//   US NFP (BLS Employment Situation):
//     https://www.bls.gov/schedule/news_release/empsit.htm
//   US CPI (BLS Consumer Price Index):
//     https://www.bls.gov/schedule/news_release/cpi.htm
//   EU CPI flash (Eurostat "Flash estimate inflation euro area"):
//     https://ec.europa.eu/eurostat/news/release-calendar
//
// Dates below cover H2 2026 and all of 2027. They are scheduled
// decision/release days and may shift slightly; the countdown UI degrades
// gracefully either way. economicCalendar.test.ts fails once the last event
// is under 60 days away (NCC#366): extend the list before it runs out.

type CalendarEventType = 'ecb' | 'fomc' | 'cpi' | 'nfp' | 'gdp';
type CalendarRegion = 'EU' | 'US';

interface CalendarEvent {
  date: string; // 'YYYY-MM-DD'
  label: string;
  type: CalendarEventType;
  region: CalendarRegion;
}

export const ECONOMIC_CALENDAR: CalendarEvent[] = [
  { date: '2026-07-01', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2026-07-03', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2026-07-29', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2026-07-30', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2026-08-07', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2026-09-01', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2026-09-04', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2026-09-10', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2026-09-16', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2026-10-02', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2026-10-28', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2026-10-29', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2026-11-06', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2026-12-04', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2026-12-09', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2026-12-17', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  // 2027 (NCC#366, fetched 2026-12-07 from the official calendars above).
  { date: '2027-01-06', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-01-08', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-01-13', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-01-27', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2027-02-02', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-02-04', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2027-02-05', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-02-11', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-03-02', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-03-05', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-03-10', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-03-17', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2027-03-18', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2027-04-01', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-04-02', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-04-13', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-04-28', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2027-04-29', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2027-05-03', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-05-07', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-05-12', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-06-01', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-06-04', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-06-09', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2027-06-10', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-06-10', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2027-07-01', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-07-02', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-07-14', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-07-22', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2027-07-28', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2027-08-03', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-08-06', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-08-11', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-09-01', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-09-03', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-09-09', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2027-09-14', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-09-15', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2027-10-01', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-10-08', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-10-14', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-10-27', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2027-10-28', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
  { date: '2027-11-04', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-11-05', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-11-10', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-11-17', label: 'FOMC Decision', type: 'fomc', region: 'US' },
  { date: '2027-12-01', label: 'EU CPI Flash Est.', type: 'cpi', region: 'EU' },
  { date: '2027-12-03', label: 'US NFP Release', type: 'nfp', region: 'US' },
  { date: '2027-12-10', label: 'US CPI Release', type: 'cpi', region: 'US' },
  { date: '2027-12-16', label: 'ECB Meeting', type: 'ecb', region: 'EU' },
];

interface UpcomingEvent extends CalendarEvent {
  /** Whole days from `now` (00:00 local) to the event date. 0 = today. */
  daysUntil: number;
  isToday: boolean;
}

/** Midnight-aligned day delta so "today" is 0 regardless of clock time. */
function dayDelta(fromMs: number, isoDate: string): number {
  const a = new Date(fromMs);
  a.setHours(0, 0, 0, 0);
  const [y, m, d] = isoDate.split('-').map((p) => parseInt(p, 10));
  const b = new Date(y, m - 1, d, 0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/**
 * The next `count` events on or after today, soonest first. Past events are
 * dropped. Today's events sort first with `isToday` set.
 */
export function upcomingEvents(count = 5, now: number = Date.now()): UpcomingEvent[] {
  return ECONOMIC_CALENDAR.map((e) => {
    const daysUntil = dayDelta(now, e.date);
    return { ...e, daysUntil, isToday: daysUntil === 0 };
  })
    .filter((e) => e.daysUntil >= 0)
    .sort((a, b) => a.daysUntil - b.daysUntil)
    .slice(0, count);
}

export const EVENT_ICONS: Record<CalendarEventType, string> = {
  ecb: '🇪🇺',
  fomc: '🇺🇸',
  // Glyph names (components/Glyph.tsx), not characters to render.
  cpi: 'inflation',
  nfp: 'employment',
  gdp: 'growth',
};
