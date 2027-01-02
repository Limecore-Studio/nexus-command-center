// NCC#597: the year in review highlights follow the app's language.
import { beforeAll, describe, expect, it } from 'vitest';
import i18n, { setLanguage } from '../i18n';
import '../i18n/lazy/yearReview';
import { buildYearReview, highlightText } from './yearReview';
import type { WorkoutSession, WorkoutSet } from '../types/fitness';
import type { StudySession } from '../types/studies';
import type { Task } from '../types/tasks';

const anchor = () => new Date(2027, 0, 2);
const DAY = '2026-12-01';
const workouts = (n: number, setsEach = 0) =>
  Array.from({ length: n }, (_, i) => ({
    id: `w${i}`, date: DAY, sets: Array.from({ length: setsEach }, () => ({ exercise: 'Bench press' }) as WorkoutSet),
  })) as Array<WorkoutSession & { sets: WorkoutSet[] }>;
const study = (minutes: number) => [{ startedAt: `${DAY}T10:00:00.000Z`, durationMinutes: minutes } as StudySession];
const tasks = (n: number) =>
  Array.from({ length: n }, () => ({ completed: true, createdAt: DAY, updatedAt: `${DAY}T10:00:00.000Z` }) as Task);

const texts = (over: Partial<Parameters<typeof buildYearReview>[0]> = {}) =>
  buildYearReview({
    anchor: anchor(), transactions: [], budgetCategories: [], courses: [], sessions: [], workouts: [],
    tasks: [], holdings: [], manualAssets: [], ...over,
  }).highlights.map((h) => highlightText(i18n.t, h).replace(/[\u2068\u2069]/g, ''));

describe('year in review highlights', () => {
  beforeAll(() => setLanguage('en'));

  it('reads naturally for one and for many', async () => {
    expect(texts({ workouts: workouts(1), sessions: study(60) })).toEqual(['1 workout in 12 months.', '1 hour of study.']);
    expect(texts({ workouts: workouts(104, 1), sessions: study(7200), tasks: tasks(120) })).toEqual([
      '104 workouts, about 2.0 per week.', '120 hours of study.', '120 tasks completed.',
      'Most trained: Bench press, 104 sets.',
    ]);
    expect(texts()).toEqual(['A quiet 12 months. What you log shows up here.']);
  });

  it('never claims zero hours of study', () => {
    expect(texts({ sessions: study(20) })).toEqual(['A quiet 12 months. What you log shows up here.']);
  });

  it('uses the language of the app, its plural forms and its numbers', async () => {
    await setLanguage('fi');
    expect(texts({ workouts: workouts(104, 1), sessions: study(60) })).toEqual([
      '104 treeniä, noin 2,0 viikossa.', '1 tunti opiskelua.', 'Eniten treenattu: Bench press, 104 sarjaa.',
    ]);
    await setLanguage('ar');
    expect(texts({ workouts: workouts(2), sessions: study(180) })).toEqual(['تمرينان خلال 12 شهرًا.', expect.stringMatching(/ ساعات دراسة\.$/)]);
  });
});
