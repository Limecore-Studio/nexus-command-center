// NCC#443 (same bug as LimeLog#247) — one step count per day, from one source.
//
// Health Connect's aggregateRecords sums every app that writes Steps. On a
// Samsung phone that is Health Connect's own phone-sensor count plus Samsung
// Health's count of the same walking, so the total came out near double
// (about 13k against 7.5k). The rule: per local day, Samsung Health if it has
// steps that day, otherwise the single largest source. Never a sum.

export const SAMSUNG_HEALTH = 'com.sec.android.app.shealth';

/** The fields of a Health Connect Steps record this needs. */
export interface StepsRecordLike {
  startTime: string;
  count: number;
  metadata?: { dataOrigin?: string };
}

/** Local-day key (YYYY-MM-DD) for an instant. */
export function localDayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Per local day: the step count of the one source that day is taken from.
 *  A record belongs to the day its start falls in. */
export function stepsByDay(records: readonly StepsRecordLike[]): Map<string, number> {
  const perDay = new Map<string, Map<string, number>>();
  for (const r of records) {
    const n = Number(r?.count);
    const t = new Date(r?.startTime);
    if (!Number.isFinite(n) || n <= 0 || Number.isNaN(t.getTime())) continue;
    const day = localDayKey(t);
    const origin = r.metadata?.dataOrigin || 'unknown';
    const sources = perDay.get(day) ?? new Map<string, number>();
    sources.set(origin, (sources.get(origin) ?? 0) + n);
    perDay.set(day, sources);
  }
  const out = new Map<string, number>();
  for (const [day, sources] of perDay) {
    const samsung = sources.get(SAMSUNG_HEALTH) ?? 0;
    out.set(day, samsung > 0 ? samsung : Math.max(...sources.values()));
  }
  return out;
}
