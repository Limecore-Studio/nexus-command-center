// v2 (NCC#449) — the reads behind the Today timeline's planned blocks and
// lessons. The contract, what is and is not study, and the lesson rules are in
// studyLessons.ts; this file only selects (never writes) from the three
// granted StudyDesk tables.
import { supabase } from './supabase';
import { NO_SCHEDULE, parseEntryRows, parsePlannedRows, parseTermRows, type StudySchedule } from './studyLessons';

export * from './studyLessons';

// ── Reads ──────────────────────────────────────────────────────────────────

const isMissingTable = (e: unknown) => {
  const code = (e as { code?: string } | null)?.code;
  return code === 'PGRST205' || code === '42P01';
};

async function readRows(table: string, columns: string, userId: string, onFail: () => void, narrow?: (q: any) => any): Promise<unknown[]> {
  try {
    let q: any = supabase.from(table).select(columns).eq('user_id', userId).is('deleted_at', null);
    if (narrow) q = narrow(q);
    const { data, error } = await q.limit(1000);
    if (error) {
      if (!isMissingTable(error)) {
        console.warn(`[today] ${table} unavailable:`, error.message);
        onFail();
      }
      return [];
    }
    return (data ?? []) as unknown[];
  } catch (e) {
    console.warn(`[today] ${table} unavailable:`, (e as Error).message);
    onFail();
    return [];
  }
}

/** What the Today timeline needs for `today` (YYYY-MM-DD): the planned blocks
 *  that start that day, the terms, and the lessons of the terms that cover it.
 *  Each table is read on its own, so one failing leaves the others; `onFail`
 *  says that one did. */
export async function fetchStudySchedule(userId: string, today: string, onFail: () => void = () => {}): Promise<StudySchedule> {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(today);
  const day = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  if (!day) return NO_SCHEDULE;
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  const [planned, terms, entries] = await Promise.all([
    // Local midnight to midnight, as instants.
    readRows('planned_sessions', 'id,subject_id,starts_at,duration_minutes,title,fulfilled_by,dismissed_at,deleted_at', userId, onFail, (q) =>
      q.gte('starts_at', day.toISOString()).lt('starts_at', next.toISOString()).order('starts_at', { ascending: true }),
    ),
    readRows('academic_terms', 'id,parent_id,level,name,starts_on,ends_on,deleted_at', userId, onFail),
    readRows('timetable_entries', 'id,term_id,subject_id,title,weekday,starts_at,ends_at,room,week_parity,deleted_at', userId, onFail, (q) =>
      q.eq('weekday', day.getDay()),
    ),
  ]);
  return { planned: parsePlannedRows(planned), terms: parseTermRows(terms), entries: parseEntryRows(entries) };
}
