// NCC#443 (same bug as LimeLog#247) — one figure per day, from one source,
// for steps and calories alike.
//
// Health Connect's aggregateRecords sums every app that writes Steps. On a
// Samsung phone that is Health Connect's own phone-sensor count plus Samsung
// Health's count of the same walking, so the total came out near double
// (about 13k against 7.5k). The rule: per local day, Samsung Health if it has
// steps that day, otherwise the single largest source. Never a sum.

export const SAMSUNG_HEALTH = 'com.sec.android.app.shealth';

/** The fields of a Health Connect record this needs. Steps carry `count`;
 *  calorie records carry `kcal` (only with the plugin patch in patches/). */
export interface HealthRecordLike {
  startTime: string;
  count?: number;
  kcal?: number;
  metadata?: { dataOrigin?: string };
}

/** Local-day key (YYYY-MM-DD) for an instant. */
export function localDayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Per local day: the total of the one source that day is taken from.
 *  A record belongs to the day its start falls in. */
export function oneSourcePerDay(
  records: readonly HealthRecordLike[],
  valueOf: (r: HealthRecordLike) => unknown,
): Map<string, number> {
  const perDay = new Map<string, Map<string, number>>();
  for (const r of records) {
    const n = Number(r ? valueOf(r) : NaN);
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

/** Steps per local day (NCC#443). */
export function stepsByDay(records: readonly HealthRecordLike[]): Map<string, number> {
  return oneSourcePerDay(records, (r) => r.count);
}

/** Calories (kcal) per local day, or null when any record has no numeric
 *  `kcal`: the plugin patch is missing, and the aggregate would sum every
 *  source, so showing nothing is the honest answer. */
export function caloriesByDay(records: readonly HealthRecordLike[]): Map<string, number> | null {
  for (const r of records) {
    if (!r || typeof r !== 'object' || typeof r.kcal !== 'number' || !Number.isFinite(r.kcal)) return null;
  }
  return oneSourcePerDay(records, (r) => r.kcal);
}
