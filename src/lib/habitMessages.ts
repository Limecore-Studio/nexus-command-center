// ─── v1.5.2 Habit notification copy ──────────────────────────────────────
//
// Duolingo-style: rotating, streak-aware messages instead of a bare title.
// The variant rotates by day-of-year so the copy changes day to day but is
// deterministic (we re-pick on every app open, so it stays fresh). The texts
// are in i18n/lazy/habitNotif.json: `{{habit}}` is the habit title, `{{n}}` the
// current streak length (`n`, not `count`: the other languages are worded so
// that no plural form is needed).
//
// v1.18.1 (NCC#138): text is fixed when an alarm is scheduled. A daily habit's
// primary reminder now repeats natively and shows that same text every day
// until the app is next opened, so it uses the 'repeating' pool: no streak
// count, nothing that is only true on the day it was written.

import i18n from '../i18n';
import '../i18n/lazy/habitNotif'; // notif.habit.*

type HabitMsgKind = 'repeating' | 'evening' | 'morning' | 'milestone';

interface Msg {
  title: string;
  body: string;
}

// Each pool has three variants (t1/b1 to t3/b3). Title is short; body carries
// personality.
//
// v1.10: the emoji are gone from these titles. An Android notification renders
// them in the system's colour font, so the one place the app could not style a
// glyph was also the place it showed up beside the app icon. The copy carries
// the tone on its own; the milestone tiers below say what they mean in words
// rather than leaning on a trophy to grade them.
//
// v1.18.1 (NCC#138): 'repeating' is for a reminder that repeats, so it is true
// on any day whatever the streak.
const VARIANTS = 3;

export function habitMessage(kind: HabitMsgKind, habit: string, streak: number, seed = dayOfYear()): Msg {
  if (kind === 'milestone') return milestoneMessage(habit, streak);
  const v = (Math.abs(seed) % VARIANTS) + 1;
  const values = { habit, n: streak };
  return { title: i18n.t(`notif.habit.${kind}.t${v}`, values), body: i18n.t(`notif.habit.${kind}.b${v}`, values) };
}

function milestoneMessage(habit: string, streak: number): Msg {
  // Was a trophy / 100 / star / flame tier. The word grades the milestone
  // just as well and survives a notification shade that has no colour font.
  const tier =
    streak >= 365 ? 'year' :
    streak >= 100 ? 'hundred' :
    streak >= 30 ? 'month' : 'other';
  const values = { habit, n: streak, flair: i18n.t(`notif.habit.milestone.${tier}`) };
  return {
    title: i18n.t('notif.habit.milestone.title', values),
    body: i18n.t('notif.habit.milestone.body', values),
  };
}

/** Moved to streakMilestones.ts (#392); re-exported for existing callers. */
export { STREAK_MILESTONES } from './streakMilestones';

function dayOfYear(d: Date = new Date()): number {
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d.getTime() - start.getTime()) / 86400000);
}
