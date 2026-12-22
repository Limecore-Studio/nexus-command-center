// v1.24 (NCC#379, StudyDesk#365) — StudyDesk's breaks count as Studies breaks
// in the Life score.
//
// Suite contract (owner decision 2026-12-07; table per StudyDesk#369, applied
// 2026-12-09): NCC may READ `study_breaks`, and nothing more. This module only
// selects: it never inserts, updates or deletes, and nothing here goes through
// NCC's sync queue. RLS scopes the rows to the user; the user_id filter is
// there as well. Rows with `deleted_at` are skipped (tombstones).
//
// Like the review's study deadlines (studyDeadlines.ts) the rows are held in
// memory only, so nothing outlives the account that read them, and they are
// never written into the Life Profile: they join the manual breaks only when
// the score is computed (withStudyDeskBreaks). A missing table (an older
// server), offline or any other error reads as "no StudyDesk breaks": the
// score is then exactly what the manual breaks give, and no error is shown.
// Old NCC versions never read this table, so nothing changes for them.
import { supabase } from './supabase';
import type { DomainBreak, LifeProfile } from './lifeProfile';

export interface StudyDeskBreak {
  id: string;
  name: string;
  /** First day, inclusive, a local calendar date (YYYY-MM-DD). */
  from: string;
  /** Last day, inclusive. */
  to: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Rows as PostgREST returns them → breaks. Tombstoned, undated and
 *  back-to-front rows are dropped rather than trusted. */
export function parseStudyBreakRows(rows: unknown): StudyDeskBreak[] {
  if (!Array.isArray(rows)) return [];
  const out: StudyDeskBreak[] = [];
  for (const raw of rows) {
    const r = raw as Partial<Record<'id' | 'name' | 'start_date' | 'end_date' | 'deleted_at', unknown>> | null;
    if (!r || r.deleted_at != null) continue;
    const from = typeof r.start_date === 'string' ? r.start_date.slice(0, 10) : '';
    const to = typeof r.end_date === 'string' ? r.end_date.slice(0, 10) : '';
    if (!DATE_RE.test(from) || !DATE_RE.test(to) || from > to || typeof r.id !== 'string') continue;
    out.push({ id: r.id, name: typeof r.name === 'string' ? r.name : '', from, to });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/** This user's StudyDesk breaks. Never throws: on any failure, none, and
 *  `onFail` says so (a missing table is not a failure). */
export async function fetchStudyBreaks(userId: string, onFail?: () => void): Promise<StudyDeskBreak[]> {
  try {
    const { data, error } = await supabase
      .from('study_breaks')
      .select('id,name,start_date,end_date,deleted_at')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('start_date', { ascending: true })
      .limit(500);
    if (error) {
      // PGRST205 / 42P01: the table isn't on this server. Expected on an
      // older backend, so not worth a warning.
      const code = (error as { code?: string }).code;
      if (code !== 'PGRST205' && code !== '42P01') {
        console.warn('[life] StudyDesk breaks unavailable:', error.message);
        onFail?.();
      }
      return [];
    }
    return parseStudyBreakRows(data);
  } catch (e) {
    console.warn('[life] StudyDesk breaks unavailable:', (e as Error).message);
    onFail?.();
    return [];
  }
}

/** The profile the score sees: the manual breaks plus StudyDesk's, as Studies
 *  breaks. A new object; the stored profile is never changed by this. */
export function withStudyDeskBreaks(profile: LifeProfile, studyDesk: readonly StudyDeskBreak[]): LifeProfile {
  if (studyDesk.length === 0) return profile;
  const extra: DomainBreak[] = studyDesk.map((b) => ({ domain: 'studies', from: b.from, to: b.to }));
  return { ...profile, breaks: [...(profile.breaks ?? []), ...extra] };
}

/** The StudyDesk break covering `dayKey`, or else the next to start; null when
 *  neither. What the Life page shows under the Studies row. */
export function studyDeskBreakFor(list: readonly StudyDeskBreak[], dayKey: string): StudyDeskBreak | null {
  const ahead = list.filter((b) => b.to >= dayKey);
  return ahead.find((b) => b.from <= dayKey) ?? ahead[0] ?? null;
}
