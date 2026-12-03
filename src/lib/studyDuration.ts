// v1.23 (NCC#360) — "2 h 10 min", "4 h", "45 min" for the study target and
// this week's study time. Kept tiny and pure so the Life page and Life Profile
// settings say durations the same way, in every locale.

type T = (key: string, opts?: Record<string, unknown>) => string;

export function formatStudyDuration(totalMinutes: number, t: T): string {
  const m = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return t('life.durM', { m: rest });
  if (rest === 0) return t('life.durH', { h });
  return t('life.durHM', { h, m: rest });
}
