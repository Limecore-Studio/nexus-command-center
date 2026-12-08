// v1.24 (NCC#379) — editing breaks, for the Life page only. The scoring side
// (breakDaysOfWeek) and the sync side (sanitiseLifeProfile) stay in
// lifeProfile.ts, which is a startup module; these load with the Life page.
import { addDaysToKey, sortBreaks, type BreakDomain, type DomainBreak, type LifeProfile } from './lifeProfile';

/** The break on `domain` that covers `dayKey`, or else the next one to start;
 *  null when neither exists. What the Life page shows. */
export function breakFor(profile: LifeProfile | undefined, domain: BreakDomain, dayKey: string): DomainBreak | null {
  const ranges = (profile?.breaks ?? [])
    .filter((b) => b.domain === domain && b.to >= dayKey)
    .sort((a, b) => a.from.localeCompare(b.from));
  return ranges.find((b) => b.from <= dayKey) ?? ranges[0] ?? null;
}

/** Add a break. Ranges on the same domain that touch or overlap it merge into
 *  one, so the list never holds two answers for the same day. */
export function withBreak(profile: LifeProfile, b: DomainBreak): LifeProfile {
  let from = b.from <= b.to ? b.from : b.to;
  let to = b.from <= b.to ? b.to : b.from;
  const keep: DomainBreak[] = [];
  for (const r of profile.breaks ?? []) {
    const touches = r.domain === b.domain && r.from <= addDaysToKey(to, 1) && addDaysToKey(from, -1) <= r.to;
    if (touches) {
      if (r.from < from) from = r.from;
      if (r.to > to) to = r.to;
    } else keep.push(r);
  }
  keep.push({ domain: b.domain, from, to });
  return { ...profile, breaks: sortBreaks(keep) };
}

/** End a break: one still to come is removed; one under way ends the day
 *  before `todayKey`, so the days already on break stay on break. */
export function withBreakEnded(profile: LifeProfile, b: DomainBreak, todayKey: string): LifeProfile {
  const next: DomainBreak[] = [];
  for (const r of profile.breaks ?? []) {
    const same = r.domain === b.domain && r.from === b.from && r.to === b.to;
    if (!same) next.push(r);
    else if (r.from < todayKey) next.push({ ...r, to: addDaysToKey(todayKey, -1) });
  }
  return { ...profile, breaks: next };
}
