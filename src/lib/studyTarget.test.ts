// v1.23 (NCC#360) — the weekly study target moved from a constant (240) to the
// Life Profile. The first block pins the old formula verbatim: with no study
// target set, every score must equal what the constant produced.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildCrossDomainReport } from './crossDomainSignals';
import {
  STUDENT_PROFILE,
  type LifeProfile,
  studyTargetFor,
  currentStudyTarget,
  withStudyTarget,
  withWeeklyTarget,
  withWeight,
  withDomainEnabled,
  presetKeepingTargets,
  sanitiseLifeProfile,
  DEFAULT_WEEKLY_STUDY_TARGET_MINUTES,
  MIN_WEEKLY_STUDY_TARGET_MINUTES,
  MAX_WEEKLY_STUDY_TARGET_MINUTES,
} from './lifeProfile';
import type { StudySession } from '../types/studies';
import { withStudyBaseline, withStudyTargetThisWeek } from './studyTargetEdit';
import { formatStudyDuration } from './studyDuration';

// Wednesday 2026-12-02, noon local. Weeks start Monday: this week is 11-30,
// the previous ones 11-23, 11-16, …
const NOW = new Date(2026, 11, 2, 12, 0, 0);

function session(day: Date, minutes: number, i: number): StudySession {
  const d = new Date(day);
  d.setHours(10, 0, 0, 0);
  return {
    id: `s${i}`,
    startedAt: d.toISOString(),
    durationMinutes: minutes,
    syncStatus: 'synced',
    createdAt: d.toISOString(),
    updatedAt: d.toISOString(),
  } as StudySession;
}

/** One study session per week, `minutesByWeek[0]` in this week (on Monday). */
function sessions(minutesByWeek: number[]): StudySession[] {
  return minutesByWeek.flatMap((m, i) => {
    if (m <= 0) return [];
    const monday = new Date(2026, 10, 30 - 7 * i);
    return [session(monday, m, i)];
  });
}

/** The pre-v1.23 formula, copied from the old `lifeScoreForWeek`. */
function oldStudyScore(totalMinutes: number, pace: number): number {
  const TARGET = 240;
  const expected = TARGET * pace;
  return Math.round(totalMinutes >= TARGET ? 100 : Math.min(100, (totalMinutes / expected) * 100));
}

function studyScores(profile: LifeProfile | undefined, minutesByWeek: number[]): number[] {
  const r = buildCrossDomainReport([], sessions(minutesByWeek), [], [], [], [], minutesByWeek.length, NOW, { profile });
  return r.weeks.lifeScores.map((w) => w.study);
}

describe('study score: default target scores exactly as before', () => {
  afterEach(() => vi.useRealTimers());

  const minutes = [34, 0, 60, 120, 180, 239, 240, 600];

  for (const profile of [undefined, STUDENT_PROFILE, sanitiseLifeProfile({ preset: 'student', domains: STUDENT_PROFILE.domains })]) {
    it(`closed and in-progress weeks match the old 240 formula (${profile ? 'profile' : 'no profile'})`, () => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW); // Wednesday → pace 3/7 for week 0
      const got = studyScores(profile, minutes);
      const want = minutes.map((m, i) => oldStudyScore(m, i === 0 ? 3 / 7 : 1));
      expect(got).toEqual(want);
    });
  }

  it('keeps the pace adjustment: Monday with 34 min already reads 100', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 20, 0, 0)); // Monday → pace 1/7
    const r = buildCrossDomainReport([], sessions([35]), [], [], [], [], 1, new Date(2026, 10, 30, 20), {});
    expect(r.weeks.lifeScores[0].study).toBe(100);
    expect(oldStudyScore(35, 1 / 7)).toBe(100);
  });
});

describe('study score: per-user target', () => {
  afterEach(() => vi.useRealTimers());

  it('scores against the profile target', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const p = withStudyTarget(STUDENT_PROFILE, 120, '2026-01-05');
    // closed week with 60 min: 50 against 120 (would be 25 against 240)
    expect(studyScores(p, [0, 60])[1]).toBe(50);
    expect(studyScores(p, [0, 120])[1]).toBe(100);
  });

  it('closed weeks keep the target in force then (no drift)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    // Target lowered to 120 from this week (11-30) on: last week stays on 240.
    const p = withStudyTarget(STUDENT_PROFILE, 120, '2026-11-30');
    const [thisWeek, lastWeek] = studyScores(p, [60, 120]);
    expect(lastWeek).toBe(50); // 120 / 240
    // this week: 60 / (120 × 3/7) ≥ 1 → 100
    expect(thisWeek).toBe(100);
  });

  it('pace-adjusts the in-progress week against the user target', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW); // pace 3/7
    const p = withStudyTarget(STUDENT_PROFILE, 700, '2026-01-05');
    // expected by Wednesday = 300; 150 logged → 50
    expect(studyScores(p, [150])[0]).toBe(50);
  });
});

describe('study target model', () => {
  it('defaults to 240', () => {
    expect(DEFAULT_WEEKLY_STUDY_TARGET_MINUTES).toBe(240);
    expect(studyTargetFor(undefined, '2026-11-30')).toBe(240);
    expect(studyTargetFor(STUDENT_PROFILE, '2026-11-30')).toBe(240);
    expect(currentStudyTarget(STUDENT_PROFILE)).toBe(240);
  });

  it('resolves the newest rule in force for each week', () => {
    let p = withStudyTarget(STUDENT_PROFILE, 120, '2026-11-02');
    p = withStudyTarget(p, 600, '2026-11-23');
    expect(studyTargetFor(p, '2026-10-26')).toBe(240);
    expect(studyTargetFor(p, '2026-11-02')).toBe(120);
    expect(studyTargetFor(p, '2026-11-16')).toBe(120);
    expect(studyTargetFor(p, '2026-11-30')).toBe(600);
    expect(currentStudyTarget(p)).toBe(600);
  });

  it('replaces a rule set twice in the same week and clamps', () => {
    let p = withStudyTarget(STUDENT_PROFILE, 120, '2026-11-30');
    p = withStudyTarget(p, 5, '2026-11-30');
    expect(p.weeklyStudyTargets).toEqual([{ from: '2026-11-30', target: MIN_WEEKLY_STUDY_TARGET_MINUTES }]);
    p = withStudyTarget(p, 99999, '2026-11-30');
    expect(currentStudyTarget(p)).toBe(MAX_WEEKLY_STUDY_TARGET_MINUTES);
  });

  it('survives a sync round trip, dropping junk', () => {
    const p = withStudyTarget(STUDENT_PROFILE, 180, '2026-11-30');
    const raw = JSON.parse(JSON.stringify(p));
    raw.weeklyStudyTargets.push({ from: 'nope', target: 60 }, { from: '2026-12-07', target: 'x' });
    expect(sanitiseLifeProfile(raw).weeklyStudyTargets).toEqual([{ from: '2026-11-30', target: 180 }]);
  });
});

describe('NCC#363: domain-mix changes keep the targets', () => {
  const base = withWeeklyTarget(withStudyTarget(STUDENT_PROFILE, 180, '2026-11-30'), 5, '2026-11-30');

  it('withWeight', () => {
    const p = withWeight(base, 'finance', 40);
    expect(p.weeklyTargets).toEqual(base.weeklyTargets);
    expect(p.weeklyStudyTargets).toEqual(base.weeklyStudyTargets);
  });

  it('withDomainEnabled', () => {
    const p = withDomainEnabled(base, 'work', true);
    expect(p.weeklyTargets).toEqual(base.weeklyTargets);
    expect(p.weeklyStudyTargets).toEqual(base.weeklyStudyTargets);
  });

  it('presetKeepingTargets', () => {
    const p = presetKeepingTargets('professional', base);
    expect(p.preset).toBe('professional');
    expect(p.domains.work).toBe(25);
    expect(p.weeklyTargets).toEqual(base.weeklyTargets);
    expect(p.weeklyStudyTargets).toEqual(base.weeklyStudyTargets);
  });
});

describe('formatStudyDuration', () => {
  const t = (k: string, o?: Record<string, unknown>) => `${k}:${JSON.stringify(o)}`;
  it('picks h, h+m or m', () => {
    expect(formatStudyDuration(240, t)).toBe('life.durH:{"h":4}');
    expect(formatStudyDuration(130, t)).toBe('life.durHM:{"h":2,"m":10}');
    expect(formatStudyDuration(45, t)).toBe('life.durM:{"m":45}');
    expect(formatStudyDuration(0, t)).toBe('life.durM:{"m":0}');
  });
});

// NCC#374 — the Life page adjusts the study target for this week only.
describe('withStudyTargetThisWeek', () => {
  const W = '2026-11-30';
  const NEXT = '2026-12-07';
  const base = withStudyTarget(STUDENT_PROFILE, 300, '2026-01-05');

  it('changes this week and restores the usual from next week', () => {
    const p = withStudyTargetThisWeek(base, 120, W, NEXT);
    expect(studyTargetFor(p, W)).toBe(120);
    expect(studyTargetFor(p, NEXT)).toBe(300);
    expect(studyTargetFor(p, '2026-11-23')).toBe(300);
    expect(currentStudyTarget(p)).toBe(300);
  });

  it('stepping again keeps one restore rule; back to usual leaves no exception', () => {
    let p = withStudyTargetThisWeek(base, 120, W, NEXT);
    p = withStudyTargetThisWeek(p, 150, W, NEXT);
    expect(p.weeklyStudyTargets?.filter((r) => r.from === NEXT)).toEqual([{ from: NEXT, target: 300 }]);
    p = withStudyTargetThisWeek(p, 300, W, NEXT);
    expect(studyTargetFor(p, W)).toBe(300);
    expect(p.weeklyStudyTargets?.some((r) => r.from === NEXT)).toBe(false);
  });

  it('a new baseline from Settings ends the pending restore', () => {
    let p = withStudyTargetThisWeek(base, 120, W, NEXT);
    p = withStudyBaseline(p, 600, W);
    expect(studyTargetFor(p, W)).toBe(600);
    expect(studyTargetFor(p, NEXT)).toBe(600);
    expect(currentStudyTarget(p)).toBe(600);
  });

  it('survives sanitising (the future-dated rule is kept)', () => {
    const p = sanitiseLifeProfile(withStudyTargetThisWeek(base, 120, W, NEXT));
    expect(studyTargetFor(p, W)).toBe(120);
    expect(studyTargetFor(p, NEXT)).toBe(300);
  });
});
