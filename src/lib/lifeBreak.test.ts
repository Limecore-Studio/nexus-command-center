// v1.24 (NCC#379) — break mode: a date range in which a domain has nothing to
// do. Weeks inside it drop the domain from the Life score (the rest re-weight);
// a week partly inside it is judged on the days that are not.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { buildCrossDomainReport } from './crossDomainSignals';
import {
  STUDENT_PROFILE,
  type LifeProfile,
  addDaysToKey,
  breakDaysOfWeek,
  sanitiseLifeProfile,
  withWeight,
  presetKeepingTargets,
} from './lifeProfile';
import { breakFor, withBreak, withBreakEnded } from './lifeBreaks';
import type { StudySession } from '../types/studies';
import type { WorkoutSession } from '../types/fitness';

// Wednesday 2026-12-02, noon local. Weeks start Monday: this week is 11-30,
// then 11-23, 11-16, 11-09.
const NOW = new Date(2026, 11, 2, 12, 0, 0);
const WEEKS = ['2026-11-30', '2026-11-23', '2026-11-16', '2026-11-09'];

const at = (key: string, h = 10) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, h, 0, 0);
};
const study = (key: string, minutes: number, i: number): StudySession =>
  ({
    id: `s${i}`,
    startedAt: at(key).toISOString(),
    durationMinutes: minutes,
    syncStatus: 'synced',
    createdAt: at(key).toISOString(),
    updatedAt: at(key).toISOString(),
  }) as StudySession;
const workout = (key: string, i: number): WorkoutSession =>
  ({ id: `w${i}`, sessionType: 'strength', date: key, sets: [], syncStatus: 'synced', createdAt: at(key).toISOString() }) as WorkoutSession;

// Fitness and Studies, half each: the composite is easy to read by hand.
const HALVES: LifeProfile = {
  preset: 'custom',
  domains: { finance: 0, fitness: 50, studies: 50, work: 0, habits: 0 },
};

// Two workouts and 120 study minutes in every week, logged on Monday.
const workouts = WEEKS.flatMap((w, i) => [workout(w, i * 2), workout(addDaysToKey(w, 0), i * 2 + 1)]);
const studies = WEEKS.map((w, i) => study(w, 120, i));

function report(profile: LifeProfile | undefined) {
  return buildCrossDomainReport(workouts, studies, [], [], [], [], WEEKS.length, NOW, { profile });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW); // Wednesday → the in-progress week is 3/7 elapsed
});
afterEach(() => vi.useRealTimers());

describe('no break set: every score is exactly as before', () => {
  it('a profile with no breaks, an empty list and a synced copy score identically', () => {
    const base = report(HALVES).weeks.lifeScores;
    expect(report({ ...HALVES, breaks: [] }).weeks.lifeScores).toEqual(base);
    expect(report(sanitiseLifeProfile(HALVES)).weeks.lifeScores).toEqual(base);
    expect(base.every((w) => w.onBreak === undefined)).toBe(true);
  });

  it('matches the pre-break formulas and weighting', () => {
    const scores = report(HALVES).weeks.lifeScores;
    // Closed weeks: 2 of 3 workouts = 67, 120 of 240 min = 50, composite 58.5 → 59.
    for (const w of scores.slice(1)) {
      expect([w.workouts, w.study, w.score]).toEqual([67, 50, 59]);
    }
    // This week, Wednesday: pace 3/7. Workouts 2 / (3·3/7) → 100 (capped);
    // study 120 / (240·3/7) = 116.7 → 100.
    expect([scores[0].workouts, scores[0].study, scores[0].score]).toEqual([100, 100, 100]);
  });

  it('a break on one domain leaves every other domain and week alone', () => {
    const base = report(HALVES).weeks.lifeScores;
    const withWork = report(withBreak(HALVES, { domain: 'work', from: '2026-11-01', to: '2026-12-31' })).weeks.lifeScores;
    expect(withWork.map((w) => [w.workouts, w.study, w.score])).toEqual(base.map((w) => [w.workouts, w.study, w.score]));
  });
});

describe('a week inside a break', () => {
  it('drops the domain and re-weights the others instead of scoring it 0', () => {
    // Studies off for the whole week of 11-16.
    const p = withBreak(HALVES, { domain: 'studies', from: '2026-11-16', to: '2026-11-22' });
    const scores = report(p).weeks.lifeScores;
    const week = scores[2];
    expect(week.onBreak).toEqual({ studies: true });
    // Only Fitness counts that week: the composite is its 67, not (67 + 0) / 2.
    expect(week.score).toBe(67);
    // The weeks around it are untouched.
    expect(scores[1].score).toBe(59);
    expect(scores[3].score).toBe(59);
  });

  it('works for Fitness too, and under the Student preset', () => {
    const p = withBreak(STUDENT_PROFILE, { domain: 'fitness', from: '2026-11-23', to: '2026-11-29' });
    const week = report(p).weeks.lifeScores[1];
    expect(week.onBreak).toEqual({ fitness: true });
    // Student weights Studies and Fitness 25 each; with Fitness out, Studies
    // (the only other measured domain here) is the whole score.
    expect(week.score).toBe(week.study);
  });
});

describe('a break crossing a week boundary', () => {
  // Thursday 11-19 to Tuesday 11-24: four days of the 11-16 week, two of 11-23.
  const p = withBreak(HALVES, { domain: 'studies', from: '2026-11-19', to: '2026-11-24' });

  it('covers the right days of each week', () => {
    expect(breakDaysOfWeek(p, 'studies', '2026-11-16')).toEqual([false, false, false, true, true, true, true]);
    expect(breakDaysOfWeek(p, 'studies', '2026-11-23')).toEqual([true, true, false, false, false, false, false]);
    expect(breakDaysOfWeek(p, 'studies', '2026-11-30').includes(true)).toBe(false);
  });

  it('judges each week on the days that were not break', () => {
    const scores = report(p).weeks.lifeScores;
    // 11-16: 3 days left → target 240·3/7 = 102.9 min; 120 logged → 100.
    expect(scores[2].study).toBe(100);
    expect(scores[2].onBreak).toBeUndefined();
    expect(scores[2].score).toBe(Math.round((67 + 100) / 2));
    // 11-23: 5 days left → target 171.4; 120 / 171.4 = 70.
    expect(scores[1].study).toBe(70);
    expect(scores[1].score).toBe(Math.round((67 + 70) / 2));
  });

  it('a closed week keeps its break after the break is ended', () => {
    const before = report(p).weeks.lifeScores;
    const ended = withBreakEnded(p, p.breaks![0], '2026-11-23');
    expect(ended.breaks).toEqual([{ domain: 'studies', from: '2026-11-19', to: '2026-11-22' }]);
    expect(report(ended).weeks.lifeScores[2]).toEqual(before[2]);
  });
});

describe('the week in progress', () => {
  it('a break from Monday until today drops the domain for now', () => {
    const p = withBreak(HALVES, { domain: 'studies', from: '2026-11-30', to: '2026-12-10' });
    const week = report(p).weeks.lifeScores[0];
    expect(week.onBreak).toEqual({ studies: true });
    expect(week.score).toBe(week.workouts);
  });

  it('a break starting later this week does not change today\'s pace target', () => {
    // Friday on: Mon–Wed lived as normal, so the pace target is the usual 3/7.
    const p = withBreak(HALVES, { domain: 'studies', from: '2026-12-04', to: '2026-12-10' });
    const week = report(p).weeks.lifeScores[0];
    expect(week.onBreak).toBeUndefined();
    expect(week.study).toBe(report(HALVES).weeks.lifeScores[0].study);
  });
});

describe('storing breaks', () => {
  it('survives sync (sanitise), weight changes and preset changes', () => {
    const p = withBreak(STUDENT_PROFILE, { domain: 'studies', from: '2026-12-21', to: '2027-01-06' });
    expect(sanitiseLifeProfile(JSON.parse(JSON.stringify(p))).breaks).toEqual(p.breaks);
    expect(withWeight(p, 'finance', 40).breaks).toEqual(p.breaks);
    expect(presetKeepingTargets('professional', p).breaks).toEqual(p.breaks);
  });

  it('drops malformed entries from the cloud copy', () => {
    const p = sanitiseLifeProfile({
      ...STUDENT_PROFILE,
      breaks: [
        { domain: 'studies', from: '2026-12-21', to: '2027-01-06' },
        { domain: 'finance', from: '2026-12-21', to: '2027-01-06' }, // not a break domain
        { domain: 'work', from: '2027-01-06', to: '2026-12-21' }, // backwards
        { domain: 'work', from: 'soon', to: '2027-01-06' },
      ],
    });
    expect(p.breaks).toEqual([{ domain: 'studies', from: '2026-12-21', to: '2027-01-06' }]);
  });

  it('merges ranges that touch or overlap on the same domain', () => {
    let p = withBreak(HALVES, { domain: 'studies', from: '2026-12-21', to: '2026-12-31' });
    p = withBreak(p, { domain: 'studies', from: '2027-01-01', to: '2027-01-06' });
    p = withBreak(p, { domain: 'work', from: '2026-12-24', to: '2026-12-26' });
    expect(p.breaks).toEqual([
      { domain: 'studies', from: '2026-12-21', to: '2027-01-06' },
      { domain: 'work', from: '2026-12-24', to: '2026-12-26' },
    ]);
  });

  it('the Life page shows the current break, else the next one', () => {
    const p = withBreak(withBreak(HALVES, { domain: 'studies', from: '2026-12-21', to: '2027-01-06' }), {
      domain: 'studies', from: '2027-02-22', to: '2027-02-28',
    });
    expect(breakFor(p, 'studies', '2026-12-02')?.from).toBe('2026-12-21');
    expect(breakFor(p, 'studies', '2026-12-25')?.to).toBe('2027-01-06');
    expect(breakFor(p, 'studies', '2027-01-07')?.from).toBe('2027-02-22');
    expect(breakFor(p, 'work', '2026-12-25')).toBeNull();
  });

  it('a future break is removed outright when ended', () => {
    const p = withBreak(HALVES, { domain: 'studies', from: '2026-12-21', to: '2027-01-06' });
    expect(withBreakEnded(p, p.breaks![0], '2026-12-02').breaks).toEqual([]);
  });
});
