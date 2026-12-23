// v2 (NCC#449) — the Today timeline: one list of the day across the suite.
//
// Pure. It only SELECTS from what the apps already hold; nothing here reads a
// new table. Sources and the grant each one rests on (registry §2):
//   NCC's own    tasks, habits
//   StudyDesk    `study_sessions` (logged, already read by NCC), `assignments`
//                and `exams` (read grant 2026-11-20, v1.22), `study_breaks`
//                (read grant 2026-12-07, v1.24)
//   LimeLog      `workout_sessions` (read, already)
//   StudyDesk    `planned_sessions`, `timetable_entries` and `academic_terms`
//                (read grant 2026-12-19): planned study blocks and the day's
//                lessons. Neither is study: they are shown here and counted
//                nowhere (see lib/studyLessons.ts).
import type { Task } from '../types/tasks';
import type { Habit, HabitCompletion } from '../types/habits';
import type { StudySession, Course } from '../types/studies';
import type { WorkoutSession } from '../types/fitness';
import type { StudyDeadline } from './studyDeadlines';
import type { StudySchedule } from './studyLessons';
import { lessonsOn, minutesToHHMM } from './studyLessons';
import { isEligibleOn, dateKey } from './habitStreaks';
import { dueInstant, dueLocalDate, isDateOnly } from './taskDue';

export type TodaySource = 'task' | 'habit' | 'study' | 'planned' | 'lesson' | 'deadline' | 'workout';

export interface TodayItem {
  id: string;
  source: TodaySource;
  title: string;
  /** Local "HH:MM" when the thing has a time; absent = sometime today. */
  at?: string;
  /** For the second line: a duration, a count. */
  detail?: string;
  /** Tasks of high priority. */
  high?: boolean;
  /** Lessons: the end time ("HH:MM") and the room. */
  until?: string;
  room?: string;
  /** Done (a habit logged, ...). Done items stay in the list, struck through. */
  done?: boolean;
  /** Where tapping goes. */
  to?: string;
  /** Deadlines: exam or assignment. */
  kind?: 'exam' | 'assignment';
}

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const SOURCE_ORDER: Record<TodaySource, number> = { deadline: 0, lesson: 1, task: 2, habit: 3, planned: 4, study: 5, workout: 6 };

export interface TodayInput {
  now: Date;
  tasks: Task[];
  habits: Habit[];
  completions: HabitCompletion[];
  studySessions: StudySession[];
  courses: Course[];
  workouts: WorkoutSession[];
  /** Open exams and assignments due today (StudyDesk, read-only). */
  deadlines: StudyDeadline[];
  /** StudyDesk's planned blocks and timetable (read-only); none when absent. */
  schedule?: StudySchedule;
  /** StudyDesk's breaks (first and last day included): no lessons on those
   *  days, as in StudyDesk (NCC#474). */
  breaks: readonly { from: string; to: string }[];
  /** 0 = Sunday .. 6: where a week starts, for alternating-week lessons (NCC#475). */
  weekStart: number;
  /** Label for a workout with no type, and the unit words, so the maths stays
   *  free of i18n. */
  labels: { workout: string; study: string; planned: string; lesson: string; minutes: (n: number) => string; sets: (n: number) => string };
}

export function buildToday(input: TodayInput): TodayItem[] {
  const { now, labels } = input;
  const today = dateKey(now);
  const out: TodayItem[] = [];

  for (const t of input.tasks) {
    if (t.completed || !t.dueDate) continue;
    if (dueLocalDate(t.dueDate) !== today) continue;
    const at = isDateOnly(t.dueDate) ? undefined : (() => { const d = dueInstant(t.dueDate!); return d ? hhmm(d) : undefined; })();
    out.push({ id: `task:${t.id}`, source: 'task', title: t.title, at, high: t.priority === 'high' || undefined, to: '/tasks' });
  }

  const done = new Map<string, number>();
  for (const c of input.completions) if (c.date === today) done.set(c.habitId, c.amount);
  for (const h of input.habits) {
    if (h.archivedAt || !isEligibleOn(h, now)) continue;
    const amount = done.get(h.id);
    const isDone = h.type === 'quantified' ? amount != null && amount >= (h.targetAmount ?? 1) : amount != null;
    out.push({
      id: `habit:${h.id}`,
      source: 'habit',
      title: h.title,
      at: h.reminderTime || undefined,
      detail: h.type === 'quantified' && h.targetAmount ? `${amount ?? 0}/${h.targetAmount}${h.unit ? ` ${h.unit}` : ''}` : undefined,
      done: isDone,
      to: '/habits',
    });
  }

  const courseName = new Map(input.courses.map((c) => [c.id, c.name]));
  for (const s of input.studySessions) {
    const d = new Date(s.startedAt);
    if (Number.isNaN(d.getTime()) || dateKey(d) !== today) continue;
    const subject = s.subjectId ? courseName.get(s.subjectId) : undefined;
    out.push({
      id: `study:${s.id}`,
      source: 'study',
      title: subject ?? labels.study,
      at: hhmm(d),
      detail: labels.minutes(s.durationMinutes),
      done: true,
    });
  }

  const sched = input.schedule;
  if (sched) {
    for (const p of sched.planned) {
      if (p.date !== today) continue;
      const subject = p.subjectId ? courseName.get(p.subjectId) : undefined;
      out.push({
        id: `planned:${p.id}`,
        source: 'planned',
        title: p.title || subject || labels.planned,
        at: p.at,
        detail: labels.minutes(p.durationMinutes),
      });
    }
    const holiday = input.breaks.some((b) => b.from <= today && today <= b.to);
    for (const l of holiday ? [] : lessonsOn(sched, today, input.weekStart)) {
      const subject = l.subjectId ? courseName.get(l.subjectId) : undefined;
      out.push({
        id: `lesson:${l.id}`,
        source: 'lesson',
        title: l.title || subject || labels.lesson,
        at: minutesToHHMM(l.startMin),
        until: minutesToHHMM(l.endMin),
        room: l.room || undefined,
      });
    }
  }

  for (const w of input.workouts) {
    if (w.date.slice(0, 10) !== today) continue;
    out.push({
      id: `workout:${w.id}`,
      source: 'workout',
      title: w.sessionType || labels.workout,
      detail: w.sets?.length ? labels.sets(w.sets.length) : undefined,
      done: true,
    });
  }

  for (const d of input.deadlines) {
    if (d.dueDate !== today) continue;
    out.push({ id: `deadline:${d.kind}:${d.id}`, source: 'deadline', title: d.title, kind: d.kind });
  }

  // Timed first, in time order; then the rest of the day grouped by source.
  return out.sort((a, b) => {
    if (a.at && b.at) return a.at.localeCompare(b.at) || SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source];
    if (a.at) return -1;
    if (b.at) return 1;
    return SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source] || a.title.localeCompare(b.title);
  });
}

/** Open tasks whose day has passed: shown as one count, not a row each. */
export function overdueCount(tasks: Task[], now: Date): number {
  const today = dateKey(now);
  let n = 0;
  for (const t of tasks) {
    if (t.completed || !t.dueDate) continue;
    const d = dueLocalDate(t.dueDate);
    if (d && d < today) n++;
  }
  return n;
}
