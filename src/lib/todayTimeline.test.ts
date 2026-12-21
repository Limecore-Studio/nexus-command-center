import { describe, expect, it } from 'vitest';
import { buildToday, overdueCount } from './todayTimeline';
import { parseEntryRows, resolveWeekStart, timeToMinutes } from './studyLessons';

const now = new Date(2026, 11, 18, 14, 0); // Fri 18 Dec 2026, 14:00 local
const labels = { workout: 'Workout', study: 'Study', planned: 'Planned study', lesson: 'Lesson', minutes: (n: number) => `${n} min`, sets: (n: number) => `${n} sets` };
const base = { now, tasks: [], habits: [], completions: [], studySessions: [], courses: [], workouts: [], deadlines: [], labels, breaks: [], weekStart: 1 };
const task = (o: object) => ({ id: 't', title: 'Task', completed: false, priority: 'medium', syncStatus: 'synced', createdAt: '', updatedAt: '', ...o }) as any;
const habit = (o: object) => ({ id: 'h', title: 'Read', type: 'binary', frequencyKind: 'daily', syncStatus: 'synced', createdAt: '', updatedAt: '', ...o }) as any;

// v2 (NCC#449): the Today timeline, from granted reads only.
describe('buildToday', () => {
  it('puts timed things first in time order, then the day grouped by source', () => {
    const items = buildToday({
      ...base,
      tasks: [task({ id: 'a', title: 'Call bank', dueDate: '2026-12-18' }), task({ id: 'b', title: 'Pick up', dueDate: new Date(2026, 11, 18, 17, 30).toISOString() })],
      habits: [habit({ id: 'h1', title: 'Stretch', reminderTime: '07:30' })],
      studySessions: [{ id: 's', startedAt: new Date(2026, 11, 18, 9, 0).toISOString(), durationMinutes: 45, subjectId: 'c1' } as any],
      courses: [{ id: 'c1', name: 'Maths' } as any],
      workouts: [{ id: 'w', date: '2026-12-18', sessionType: 'Push', sets: [{}, {}, {}] } as any],
      deadlines: [{ id: 'e', kind: 'exam', title: 'Physics exam', dueDate: '2026-12-18', subjectId: 'c1' }],
    });
    expect(items.map((i) => i.id)).toEqual(['habit:h1', 'study:s', 'task:b', 'deadline:exam:e', 'task:a', 'workout:w']);
    expect(items.find((i) => i.id === 'study:s')).toMatchObject({ title: 'Study · Maths', at: '09:00', detail: '45 min', done: true });
    expect(items.find((i) => i.id === 'workout:w')).toMatchObject({ title: 'Push', detail: '3 sets' });
  });

  it("leaves out other days, finished tasks, archived habits and rest days", () => {
    const items = buildToday({
      ...base,
      tasks: [task({ id: 'x', dueDate: '2026-12-19' }), task({ id: 'y', dueDate: '2026-12-18', completed: true }), task({ id: 'z' })],
      habits: [habit({ id: 'old', archivedAt: 'x' }), habit({ id: 'mon', frequencyKind: 'specific_days', daysOfWeek: [1] })],
      studySessions: [{ id: 's', startedAt: new Date(2026, 11, 17, 9, 0).toISOString(), durationMinutes: 30 } as any],
      workouts: [{ id: 'w', date: '2026-12-17', sets: [] } as any],
      deadlines: [{ id: 'e', kind: 'assignment', title: 'Essay', dueDate: '2026-12-19', subjectId: 'c' }],
    });
    expect(items).toEqual([]);
  });

  it('a habit is done once logged; a quantified one when it reaches its target', () => {
    const items = buildToday({
      ...base,
      habits: [habit({ id: 'a' }), habit({ id: 'b' }), habit({ id: 'q', type: 'quantified', targetAmount: 8, unit: 'glasses' })],
      completions: [{ id: 'c1', habitId: 'a', date: '2026-12-18', amount: 1 }, { id: 'c2', habitId: 'q', date: '2026-12-18', amount: 5 }] as any,
    });
    expect(items.find((i) => i.id === 'habit:a')?.done).toBe(true);
    expect(items.find((i) => i.id === 'habit:b')?.done).toBe(false);
    expect(items.find((i) => i.id === 'habit:q')).toMatchObject({ done: false, detail: '5/8 glasses' });
  });

  it('counts overdue open tasks separately', () => {
    expect(overdueCount([task({ dueDate: '2026-12-17' }), task({ dueDate: '2026-12-18' }), task({ dueDate: '2026-12-10', completed: true })], now)).toBe(1);
  });
});

describe('buildToday: StudyDesk planned blocks and lessons (read grant 2026-12-19)', () => {
  const schedule = {
    planned: [
      { id: 'p1', subjectId: 'c1', date: '2026-12-18', at: '16:00', durationMinutes: 50 },
      { id: 'p2', date: '2026-12-19', at: '10:00', durationMinutes: 30 },
    ],
    terms: [{ id: 't1', level: 'semester' as const, name: 'Autumn', startsOn: '2026-08-10', endsOn: '2026-12-22' }],
    // 2026-12-18 is a Friday (5).
    entries: [{ id: 'l1', termId: 't1', subjectId: 'c1', weekday: 5, startMin: 495, endMin: 555, room: 'B12', weekParity: null as null }],
  };

  it("shows today's planned blocks and lessons in time order, with their times and room", () => {
    const items = buildToday({ ...base, courses: [{ id: 'c1', name: 'Maths' } as any], schedule });
    expect(items.map((i) => i.id)).toEqual(['lesson:l1', 'planned:p1']);
    expect(items[0]).toMatchObject({ title: 'Maths', at: '08:15', detail: '08:15–09:15 · B12' });
    expect(items[1]).toMatchObject({ title: 'Planned study · Maths', at: '16:00', detail: '50 min' });
    expect(items.every((i) => !i.done)).toBe(true);
  });

  it('is exactly the old timeline when there is no schedule', () => {
    expect(buildToday({ ...base })).toEqual(buildToday({ ...base, schedule: { planned: [], terms: [], entries: [] } }));
  });

  it('a lesson or plan adds nothing a study signal could read: it is never a study item', () => {
    const items = buildToday({ ...base, schedule });
    expect(items.some((i) => i.source === 'study')).toBe(false);
  });
});

// NCC#474, #475: the lessons must be the ones StudyDesk shows.
describe('buildToday: lessons on breaks and alternating weeks', () => {
  const lesson = (o: object) => ({ id: 'l', termId: 't', title: 'Maths', weekday: 1, startMin: 480, endMin: 540, weekParity: null, ...o });
  const terms = [{ id: 't', level: 'period' as const, name: 'P1', startsOn: '2026-08-09', endsOn: '2027-06-01' }];
  const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);
  const titles = (o: object) => buildToday({ ...base, ...o }).map((i) => i.title);

  it('shows no lessons on a break day, first and last day included (NCC#474)', () => {
    const schedule = { planned: [], terms, entries: [lesson({})] };
    const breaks = [{ id: 'b', name: 'Christmas', from: '2026-12-21', to: '2026-12-28' }];
    expect(titles({ now: at(2026, 12, 21), schedule, breaks })).toEqual([]);
    expect(titles({ now: at(2026, 12, 28), schedule, breaks })).toEqual([]);
    expect(titles({ now: at(2026, 12, 14), schedule, breaks })).toEqual(['Maths']);
    expect(titles({ now: at(2027, 1, 4), schedule, breaks })).toEqual(['Maths']);
  });

  it('counts A/B weeks from the week start it is given (NCC#475)', () => {
    // Term starts Sunday 9 Aug; Monday the 10th is in its first (odd) week
    // when weeks start on Sunday, in its second when they start on Monday.
    const schedule = { planned: [], terms, entries: [lesson({ weekParity: 1 })] };
    expect(titles({ now: at(2026, 8, 10), schedule, weekStart: 0 })).toEqual(['Maths']);
    expect(titles({ now: at(2026, 8, 10), schedule, weekStart: 1 })).toEqual([]);
  });

  it("takes the week start from the locale, as StudyDesk's automatic setting does", () => {
    expect([resolveWeekStart('en-US'), resolveWeekStart('en-GB'), resolveWeekStart('fi'), resolveWeekStart('ar-EG')]).toEqual([0, 1, 1, 6]);
  });
});

// NCC#476 — StudyDesk reads no hour above 23, so it drops such a lesson.
describe('lesson times, as StudyDesk reads them', () => {
  it('a lesson ending at 24:00 is not shown', () => {
    expect([timeToMinutes('23:59:00'), timeToMinutes('24:00:00')]).toEqual([1439, null]);
    const rows = parseEntryRows([{ id: 'l', term_id: 't', weekday: 1, starts_at: '22:00:00', ends_at: '24:00:00' }]);
    expect(rows).toEqual([]);
  });
});
