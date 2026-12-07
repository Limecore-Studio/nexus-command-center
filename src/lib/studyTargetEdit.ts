// v1.23 (NCC#374) — editing the study target from the Life page and from
// Settings › Life profile. Its own module, imported only by those two lazy
// screens, so it shares their chunk instead of growing startup, where
// lib/lifeProfile.ts loads.
import {
  clampStudyTarget,
  currentStudyTarget,
  withRule,
  DEFAULT_WEEKLY_STUDY_TARGET_MINUTES,
  type LifeProfile,
} from './lifeProfile';

/** Settings: set the usual study target from `fromWeekKey` forward. Unlike
 *  `withStudyTarget` it also drops later rules, so a new baseline ends a
 *  one-week exception that was waiting to restore the old one. */
export function withStudyBaseline(profile: LifeProfile, minutes: number, fromWeekKey: string): LifeProfile {
  const clamped = clampStudyTarget(minutes) ?? DEFAULT_WEEKLY_STUDY_TARGET_MINUTES;
  const earlier = (profile.weeklyStudyTargets ?? []).filter((r) => r.from <= fromWeekKey);
  return { ...profile, weeklyStudyTargets: withRule(earlier, fromWeekKey, clamped) };
}

/**
 * Life page: the study target for this week only, the counterpart of the
 * workout override. Written as two rules in `weeklyStudyTargets` rather than a
 * new override map, so no synced field changes and older app versions read it
 * correctly: `minutes` from `weekKey`, then the usual target again from
 * `nextWeekKey`. Setting it back to the usual drops the restore rule, so only
 * genuine exceptions are stored.
 */
export function withStudyTargetThisWeek(
  profile: LifeProfile,
  minutes: number,
  weekKey: string,
  nextWeekKey: string,
): LifeProfile {
  const usual = currentStudyTarget(profile);
  const clamped = clampStudyTarget(minutes) ?? usual;
  let rules = withRule(profile.weeklyStudyTargets, weekKey, clamped).filter((r) => r.from !== nextWeekKey);
  if (clamped !== usual) rules = withRule(rules, nextWeekKey, usual);
  return { ...profile, weeklyStudyTargets: rules };
}
