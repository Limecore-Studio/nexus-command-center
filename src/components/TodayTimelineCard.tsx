// v2 (NCC#449) — the Today timeline: tasks and habits from NCC, logged study
// sessions and exam / assignment deadlines from StudyDesk, workouts from
// LimeLog, in one list for the day. Read-only: it selects from stores the app
// already fills and from the StudyDesk reads that were granted (exams and
// assignments, breaks, and since 2026-12-19 planned sessions, lessons and the
// terms they hang off). Planned blocks and lessons are shown here only: they
// are not study and feed no study signal. See lib/todayTimeline.ts.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useTaskStore } from '../store/useTaskStore';
import { useHabitsStore } from '../store/useHabitsStore';
import { useStudiesStore } from '../store/useStudiesStore';
import { useFitnessStore } from '../store/useFitnessStore';
import { db } from '../db/database';
import type { Course } from '../types/studies';
import { useSessionStore } from '../store/useSessionStore';
import { fetchStudyDeadlines, type StudyDeadline } from '../lib/studyDeadlines';
import { fetchStudySchedule, resolveWeekStart, NO_SCHEDULE, type StudySchedule } from '../lib/studySchedule';
import { fetchStudyBreaks, studyDeskBreakFor, type StudyDeskBreak } from '../lib/studyBreaks';
import { buildToday, overdueCount, type TodayItem } from '../lib/todayTimeline';
import { formatLocale, localDateKey } from '../utils/formatters';
import '../i18n/lazy/home';

const DOT: Record<TodayItem['source'], string> = {
  task: 'bg-primary',
  habit: 'bg-success',
  study: 'bg-warning',
  planned: 'bg-warning/50',
  lesson: 'bg-primary/60',
  deadline: 'bg-danger',
  workout: 'bg-text-muted',
};

type Read<T> = { key: string; rows: T };
const NONE: never[] = [];

// `rows` (NCC#462, the widget's height): how many entries show, the rest as
// "+N"; `compact`: half width on a phone, so the second line of each entry drops.
export default function TodayTimelineCard({ rows = Infinity, compact = false }: { rows?: number; compact?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const userId = useSessionStore((s) => s.user?.id);
  const tasks = useTaskStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const completions = useHabitsStore((s) => s.completions);
  const studySessions = useStudiesStore((s) => s.studySessions);
  const courses = useStudiesStore((s) => s.courses);
  const workouts = useFitnessStore((s) => s.sessions);

  // StudyDesk's exams, assignments and breaks are read on demand and kept in
  // memory only. Offline or signed out: none, and the card still works.
  // Read again on return to the app and when the network comes back: the rows
  // may have changed in StudyDesk, or the first read failed offline.
  const [returns, setReturns] = useState(0);
  useEffect(() => {
    // Not while offline: a failed read gives nothing and would drop the rows.
    const again = () => {
      if (navigator.onLine !== false) setReturns((n) => n + 1);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') again();
    };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Names also come from archived courses, which the store leaves out: their
  // sessions and lessons are still shown.
  const [allCourses, setAllCourses] = useState<Course[]>([]);
  useEffect(() => {
    let cancelled = false;
    void db.courses.toArray().then((c) => !cancelled && setAllCourses(c)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [courses]);

  const today = localDateKey(new Date());
  // Each with the account and day it was read for, so a failed read keeps what
  // is on screen (NCC#525) and never shows another account's or day's rows.
  const key = `${userId}:${today}`;
  const [deadlineRead, setDeadlines] = useState<Read<StudyDeadline[]>>({ key: '', rows: [] });
  const [breakRead, setBreaks] = useState<Read<StudyDeskBreak[]>>({ key: '', rows: [] });
  const [scheduleRead, setSchedule] = useState<Read<StudySchedule>>({ key: '', rows: NO_SCHEDULE });
  const deadlines = deadlineRead.key === key ? deadlineRead.rows : NONE;
  const breaks = breakRead.key === key ? breakRead.rows : NONE;
  const schedule = scheduleRead.key === key ? scheduleRead.rows : NO_SCHEDULE;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const readFor = `${userId}:${today}`;
    const failed = { deadlines: false, breaks: false, schedule: false };
    const take = <T,>(rows: T, bad: boolean) => (prev: Read<T>): Read<T> =>
      bad && prev.key === readFor ? prev : { key: readFor, rows };
    void fetchStudyDeadlines(userId, today, today, () => (failed.deadlines = true)).then(
      (d) => !cancelled && setDeadlines(take(d, failed.deadlines)),
    );
    // Together, so a break day's lessons never show while the breaks load.
    void Promise.all([
      fetchStudyBreaks(userId, () => (failed.breaks = true)),
      fetchStudySchedule(userId, today, () => (failed.schedule = true)),
    ]).then(([b, sc]) => {
      if (cancelled) return;
      setBreaks(take(b, failed.breaks));
      setSchedule(take(sc, failed.schedule));
    });
    return () => {
      cancelled = true;
    };
  }, [userId, today, returns]);

  const now = new Date();
  const items = useMemo(
    () =>
      buildToday({
        now: new Date(),
        tasks,
        habits,
        completions,
        studySessions,
        courses: [...allCourses, ...courses],
        workouts,
        deadlines: userId ? deadlines : [],
        schedule: userId ? schedule : undefined,
        breaks: userId ? breaks : [],
        weekStart: resolveWeekStart(formatLocale()),
        labels: {
          planned: t('home.today.planned'),
          lesson: t('home.today.lesson'),
          workout: t('home.today.workout'),
          study: t('home.today.study'),
          minutes: (n) => t('home.today.minutes', { count: n }),
          sets: (n) => t('home.today.sets', { count: n }),
        },
      }),
    // `today` re-runs it at midnight; the rest are the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, habits, completions, studySessions, courses, allCourses, workouts, deadlines, breaks, schedule, userId, today, t],
  );
  const overdue = overdueCount(tasks, now);
  const brk = userId ? studyDeskBreakFor(breaks, today) : null;
  const onBreak = brk && brk.from <= today ? brk : null;

  return (
    <section className="panel p-4" aria-labelledby="today-timeline-title">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h2 id="today-timeline-title" className="font-heading font-semibold text-sm">{t('home.today.title')}</h2>
        {overdue > 0 && (
          <button type="button" className="text-xs text-danger" onClick={() => navigate('/tasks')}>
            {t('home.today.overdue', { count: overdue })}
          </button>
        )}
      </div>
      {onBreak && <div className="text-xs text-text-muted mb-2">{t('home.today.break', { name: onBreak.name })}</div>}
      {items.length === 0 ? (
        <div className="text-[0.6875rem] text-text-muted/70 italic">{t('home.today.empty')}</div>
      ) : (
        <ul className="space-y-0.5">
          {items.slice(0, rows).map((it) => {
            const label = it.kind === 'exam' ? t('home.today.exam') : it.kind === 'assignment' ? t('home.today.assignment') : undefined;
            const Row = it.to ? 'button' : 'div';
            return (
              <li key={it.id}>
                <Row
                  {...(it.to ? { type: 'button' as const, onClick: () => navigate(it.to!) } : {})}
                  className="w-full flex items-center gap-3 py-1.5 text-start"
                >
                  <span className="w-11 flex-shrink-0 font-mono text-xs text-text-muted tabular-nums">{it.at ?? ''}</span>
                  <span aria-hidden className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${DOT[it.source]}`} />
                  <span className={`flex-1 min-w-0 flex flex-col ${it.done ? 'text-text-muted' : ''}`}>
                    <span className={`text-sm truncate ${it.done && it.source === 'habit' ? 'line-through' : ''}`}>{it.title}</span>
                    {!compact && (it.detail || label) && <span className="text-[0.6875rem] text-text-muted truncate">{[label, it.detail].filter(Boolean).join(' · ')}</span>}
                  </span>
                  {it.done && it.source === 'habit' && <Check size={14} className="text-success flex-shrink-0" aria-hidden="true" />}
                </Row>
              </li>
            );
          })}
          {items.length > rows && <li className="py-1.5 text-xs text-text-muted tabular-nums">+{items.length - rows}</li>}
        </ul>
      )}
    </section>
  );
}
