// v2 (NCC#449) — StudyDesk's planned study blocks and weekly lessons, for the
// Today timeline: the types, the row parsing and the lessons-on-a-day rules.
// Pure (no Supabase), so the timeline's maths stays testable on its own; the
// reads are in studySchedule.ts.
//
// Suite contract (owner decision 2026-12-19, recorded by the CTO in the
// registry): NCC may READ StudyDesk's `planned_sessions`, `timetable_entries`
// and `academic_terms` (the term dates a timetable hangs off), read-only. This
// module only selects: it never inserts, updates or deletes them, and nothing
// here goes through NCC's sync queue. RLS scopes the rows; the user_id filter
// is there as well. Rows with `deleted_at` are skipped. They are held in
// memory only, so nothing outlives the account that read them.
//
// NEITHER IS STUDY. A lesson is not self-directed study and a planned block is
// only an intention: both appear on the Today timeline and nowhere else.
// Nothing here writes `study_sessions`, and no study signal or Life score
// reads these rows (registry §2: StudyDesk keeps `planned_sessions` apart from
// `study_sessions` on purpose, and a lesson must never become a study session).
//
// Any failure (offline, a table missing on an older server, a bad row) reads
// as "none": the timeline then shows what it showed before.
//
// The lesson rules are a port of StudyDesk's src/lib/timetable.js `lessonsOn`
// (specificity of the term level, alternating weeks counted from the term's
// start, a blank term inheriting its parent's dates), so both apps agree about
// which lessons fall on a day. Weekday is JS `getDay()` (0 = Sunday).

export interface PlannedBlock {
  id: string;
  subjectId?: string;
  /** Local YYYY-MM-DD. */
  date: string;
  /** Local HH:MM. */
  at: string;
  durationMinutes: number;
  title?: string;
}

export type TermLevel = 'year' | 'semester' | 'period';

export interface Term {
  id: string;
  parentId?: string;
  level: TermLevel;
  name: string;
  startsOn?: string;
  endsOn?: string;
}

export interface TimetableEntry {
  id: string;
  termId: string;
  subjectId?: string;
  title?: string;
  /** 0 = Sunday .. 6 = Saturday. */
  weekday: number;
  /** Minutes past midnight. */
  startMin: number;
  endMin: number;
  room?: string;
  /** null = every week, 1 = odd weeks, 2 = even weeks (counted from the term's start). */
  weekParity: 1 | 2 | null;
}

export interface Lesson {
  id: string;
  title?: string;
  subjectId?: string;
  room?: string;
  startMin: number;
  endMin: number;
}

export interface StudySchedule {
  planned: PlannedBlock[];
  terms: Term[];
  entries: TimetableEntry[];
}

export const NO_SCHEDULE: StudySchedule = { planned: [], terms: [], entries: [] };

const pad = (n: number) => String(n).padStart(2, '0');
const DATE_RE = /^\d{4}-\d{2}-\d{2}/;

/** "08:15:00" → 495; null when it is not a time. */
export function timeToMinutes(t: unknown): number | null {
  if (typeof t !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h <= 24 && min < 60 ? h * 60 + min : null;
}

export const minutesToHHMM = (n: number) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;

function localDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ── Rows → objects (pure, tested) ──────────────────────────────────────────

type Raw = Record<string, unknown> | null;
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

export function parsePlannedRows(rows: unknown): PlannedBlock[] {
  if (!Array.isArray(rows)) return [];
  const out: PlannedBlock[] = [];
  for (const raw of rows as Raw[]) {
    // A block that was done (fulfilled) is a logged study session already, and
    // one the user dismissed is not coming: neither belongs on the day as a plan.
    if (!raw || raw.deleted_at != null || raw.dismissed_at != null || raw.fulfilled_by != null) continue;
    const at = new Date(String(raw.starts_at));
    const minutes = Number(raw.duration_minutes);
    if (typeof raw.id !== 'string' || Number.isNaN(at.getTime()) || !Number.isFinite(minutes) || minutes < 1) continue;
    out.push({
      id: raw.id,
      subjectId: str(raw.subject_id),
      date: keyOf(at),
      at: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
      durationMinutes: minutes,
      title: str(raw.title),
    });
  }
  return out;
}

export function parseTermRows(rows: unknown): Term[] {
  if (!Array.isArray(rows)) return [];
  const out: Term[] = [];
  for (const raw of rows as Raw[]) {
    if (!raw || raw.deleted_at != null || typeof raw.id !== 'string') continue;
    if (raw.level !== 'year' && raw.level !== 'semester' && raw.level !== 'period') continue;
    out.push({
      id: raw.id,
      parentId: str(raw.parent_id),
      level: raw.level,
      name: typeof raw.name === 'string' ? raw.name : '',
      startsOn: typeof raw.starts_on === 'string' && DATE_RE.test(raw.starts_on) ? raw.starts_on.slice(0, 10) : undefined,
      endsOn: typeof raw.ends_on === 'string' && DATE_RE.test(raw.ends_on) ? raw.ends_on.slice(0, 10) : undefined,
    });
  }
  return out;
}

export function parseEntryRows(rows: unknown): TimetableEntry[] {
  if (!Array.isArray(rows)) return [];
  const out: TimetableEntry[] = [];
  for (const raw of rows as Raw[]) {
    if (!raw || raw.deleted_at != null || typeof raw.id !== 'string' || typeof raw.term_id !== 'string') continue;
    const startMin = timeToMinutes(raw.starts_at);
    const endMin = timeToMinutes(raw.ends_at);
    const weekday = Number(raw.weekday);
    // A row that fails a parse, or ends before it starts, is dropped rather
    // than clamped: clamping would invent a duration nobody entered.
    if (startMin === null || endMin === null || endMin <= startMin || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) continue;
    out.push({
      id: raw.id,
      termId: raw.term_id,
      subjectId: str(raw.subject_id),
      title: str(raw.title),
      weekday,
      startMin,
      endMin,
      room: str(raw.room),
      weekParity: raw.week_parity === 1 || raw.week_parity === 2 ? raw.week_parity : null,
    });
  }
  return out;
}

// ── Lessons on a day (port of StudyDesk lessonsOn) ─────────────────────────

const RANK: Record<TermLevel, number> = { year: 0, semester: 1, period: 2 };

function ancestry(term: Term, byId: Map<string, Term>): Term[] {
  const chain: Term[] = [];
  const seen = new Set<string>();
  let cur: Term | undefined = term;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.push(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return chain;
}

/** A term's own dates, each falling back to the nearest ancestor that has one. */
export function resolveTermRange(term: Term, byId: Map<string, Term>): { from?: string; to?: string } {
  let from: string | undefined;
  let to: string | undefined;
  for (const node of ancestry(term, byId)) {
    if (!from && node.startsOn) from = node.startsOn;
    if (!to && node.endsOn) to = node.endsOn;
    if (from && to) break;
  }
  return { from, to };
}

/** Covered when on or after the start and not past the end; no start = never
 *  (a timetable with no beginning would cover every past week). */
function covers(term: Term, byId: Map<string, Term>, iso: string): boolean {
  const { from, to } = resolveTermRange(term, byId);
  if (!from || iso < from) return false;
  return !(to && iso > to);
}

// Regions that start the week on Sunday, for runtimes without Intl week data.
const SUNDAY_FIRST_REGIONS = new Set(['US', 'CA', 'PT', 'BR', 'IN', 'ID']);

/** The first day of the week (0 = Sunday .. 6) for a locale: StudyDesk's
 *  `resolveWeekStart` without its user override, which lives only on the
 *  device that set it (NCC#475). */
export function resolveWeekStart(locale: string): number {
  try {
    const l = new Intl.Locale(locale) as Intl.Locale & { weekInfo?: { firstDay?: number }; getWeekInfo?: () => { firstDay?: number } };
    // weekInfo is 1 = Monday .. 7 = Sunday.
    const first = l.weekInfo?.firstDay ?? l.getWeekInfo?.().firstDay;
    if (first) return first === 7 ? 0 : first;
  } catch {
    /* fall through to the table */
  }
  const region = String(locale || '').split('-')[1];
  return region && SUNDAY_FIRST_REGIONS.has(region.toUpperCase()) ? 0 : 1;
}

/** 1 (odd) or 2 (even), counted in whole weeks from the term's start, aligned
 *  to `weekStart`; null when a date is unusable, which shows the lesson. */
export function weekParityOf(iso: string, termStart: string | undefined, weekStart = 1): 1 | 2 | null {
  const day = localDate(iso);
  const start = termStart ? localDate(termStart) : null;
  if (!day || !start) return null;
  const snap = (d: Date) => {
    const c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    c.setDate(c.getDate() - ((c.getDay() - weekStart + 7) % 7));
    return c;
  };
  const days = Math.round((snap(day).getTime() - snap(start).getTime()) / 86_400_000);
  const weeks = Math.floor(days / 7);
  return ((weeks % 2) + 2) % 2 === 0 ? 1 : 2;
}

/**
 * Lessons on `iso` (YYYY-MM-DD). When a date is covered by terms at several
 * levels and more than one has lessons for that weekday, the deepest level
 * wins outright (a period overrides its semester); a term with none is
 * transparent. Terms at one level accumulate.
 */
export function lessonsOn(schedule: Pick<StudySchedule, 'terms' | 'entries'>, iso: string, weekStart = 1): Lesson[] {
  const date = localDate(iso);
  if (!date || schedule.entries.length === 0) return [];
  const weekday = date.getDay();
  const byId = new Map(schedule.terms.map((t) => [t.id, t]));
  const covering = schedule.terms
    .filter((t) => covers(t, byId, iso))
    .sort((a, b) => RANK[b.level] - RANK[a.level] || a.name.localeCompare(b.name));

  let chosenRank = -1;
  let chosen: TimetableEntry[] = [];
  for (const term of covering) {
    const rank = RANK[term.level];
    if (rank < chosenRank) break;
    const forWeekday = schedule.entries.filter((e) => e.termId === term.id && e.weekday === weekday);
    // Specificity is decided by whether the term has lessons that weekday AT
    // ALL, not by whether they run this week, so an off-week does not fall
    // through to the semester's lesson.
    if (forWeekday.length === 0) continue;
    const parity = weekParityOf(iso, resolveTermRange(term, byId).from, weekStart);
    if (rank > chosenRank) {
      chosenRank = rank;
      chosen = [];
    }
    chosen.push(...forWeekday.filter((e) => e.weekParity === null || parity === null || e.weekParity === parity));
  }

  return chosen
    .map((e) => ({ id: e.id, title: e.title, subjectId: e.subjectId, room: e.room, startMin: e.startMin, endMin: e.endMin }))
    .sort((a, b) => a.startMin - b.startMin);
}

