import { describe, it, expect, vi, beforeEach } from 'vitest';

const holder = vi.hoisted(() => ({ calls: [] as string[], fail: new Set<string>(), data: {} as Record<string, unknown[]> }));
vi.mock('./supabase', () => ({
  supabase: {
    from(table: string) {
      holder.calls.push(`from:${table}`);
      const q: any = {
        select: () => (holder.calls.push(`select:${table}`), q),
        eq: () => q,
        is: () => q,
        gte: () => q,
        lt: () => q,
        order: () => q,
        limit: () => Promise.resolve(holder.fail.has(table) ? { data: null, error: { code: 'PGRST205', message: 'missing' } } : { data: holder.data[table] ?? [], error: null }),
        insert: () => { throw new Error('write'); },
        update: () => { throw new Error('write'); },
        upsert: () => { throw new Error('write'); },
        delete: () => { throw new Error('write'); },
      };
      return q;
    },
  },
}));

const S = await import('./studySchedule');

const term = (o: object = {}) => ({ id: 't', level: 'semester' as const, name: 'S', startsOn: '2026-08-10', endsOn: '2026-12-22', ...o });
const entry = (o: object = {}) => ({ id: 'e', termId: 't', weekday: 5, startMin: 495, endMin: 555, weekParity: null as 1 | 2 | null, ...o });

describe('lessonsOn (port of StudyDesk lessonsOn)', () => {
  it('a weekly lesson on its weekday, inside the term only', () => {
    const sc = { terms: [term()], entries: [entry()] };
    expect(S.lessonsOn(sc, '2026-12-18').map((l) => l.id)).toEqual(['e']); // Friday
    expect(S.lessonsOn(sc, '2026-12-17')).toEqual([]); // Thursday
    expect(S.lessonsOn(sc, '2026-12-25')).toEqual([]); // after the term
    expect(S.lessonsOn(sc, '2026-08-07')).toEqual([]); // before it
  });
  it('a term with no start covers nothing; no end means still running', () => {
    expect(S.lessonsOn({ terms: [term({ startsOn: undefined })], entries: [entry()] }, '2026-12-18')).toEqual([]);
    expect(S.lessonsOn({ terms: [term({ endsOn: undefined })], entries: [entry()] }, '2027-03-05')).toHaveLength(1);
  });
  it('a blank period inherits its semester\'s dates', () => {
    const sc = { terms: [term(), term({ id: 'p', level: 'period' as const, parentId: 't', startsOn: undefined, endsOn: undefined, name: 'P1' })], entries: [entry({ termId: 'p' })] };
    expect(S.lessonsOn(sc, '2026-12-18')).toHaveLength(1);
  });
  it('alternating weeks count from the term start, Monday-aligned (week 1 is odd)', () => {
    const sc = { terms: [term({ startsOn: '2026-12-07' })], entries: [entry({ weekParity: 1 }), entry({ id: 'f', weekParity: 2 })] };
    // 2026-12-07 is a Monday: that week is week 1 (odd); 12-14 week 2; 12-21 week 3.
    expect(S.lessonsOn(sc, '2026-12-11').map((l) => l.id)).toEqual(['e']);
    expect(S.lessonsOn(sc, '2026-12-18').map((l) => l.id)).toEqual(['f']);
    expect(S.lessonsOn(sc, '2026-12-25')).toEqual([]);
    expect(S.weekParityOf('2026-12-21', '2026-12-07')).toBe(1);
  });
  it('a period with lessons that weekday overrides its semester, even on its off week; an empty one is transparent', () => {
    const terms = [term(), term({ id: 'p', level: 'period' as const, parentId: 't', startsOn: '2026-12-07', endsOn: '2026-12-22', name: 'P' })];
    const sem = entry({ id: 'sem' });
    const per = entry({ id: 'per', termId: 'p', weekParity: 2 });
    expect(S.lessonsOn({ terms, entries: [sem, per] }, '2026-12-18').map((l) => l.id)).toEqual(['per']);
    expect(S.lessonsOn({ terms, entries: [sem, per] }, '2026-12-11')).toEqual([]); // off week: not the semester's
    expect(S.lessonsOn({ terms, entries: [sem] }, '2026-12-18').map((l) => l.id)).toEqual(['sem']);
  });
  it('sorts by start time', () => {
    const sc = { terms: [term()], entries: [entry({ id: 'b', startMin: 600, endMin: 660 }), entry({ id: 'a' })] };
    expect(S.lessonsOn(sc, '2026-12-18').map((l) => l.id)).toEqual(['a', 'b']);
  });
});

describe('row parsing skips what it should', () => {
  it('tombstones, dismissed, fulfilled and bad rows', () => {
    const at = new Date(2026, 11, 18, 16, 5).toISOString();
    const rows = [
      { id: 'ok', starts_at: at, duration_minutes: 40, subject_id: 's' },
      { id: 'gone', starts_at: at, duration_minutes: 40, deleted_at: 'x' },
      { id: 'dis', starts_at: at, duration_minutes: 40, dismissed_at: 'x' },
      { id: 'done', starts_at: at, duration_minutes: 40, fulfilled_by: 'ss' },
      { id: 'bad', starts_at: 'nope', duration_minutes: 40 },
    ];
    expect(S.parsePlannedRows(rows)).toEqual([{ id: 'ok', subjectId: 's', date: '2026-12-18', at: '16:05', durationMinutes: 40, title: undefined }]);
    expect(S.parseEntryRows([
      { id: 'a', term_id: 't', weekday: 5, starts_at: '08:15:00', ends_at: '09:00:00', week_parity: 2 },
      { id: 'backwards', term_id: 't', weekday: 5, starts_at: '09:00:00', ends_at: '08:00:00' },
      { id: 'tomb', term_id: 't', weekday: 5, starts_at: '08:00:00', ends_at: '09:00:00', deleted_at: 'x' },
    ]).map((e) => e.id)).toEqual(['a']);
    expect(S.parseTermRows([{ id: 't', level: 'year', name: 'Y', deleted_at: 'x' }, { id: 'u', level: 'nope' }, { id: 'v', level: 'period', parent_id: 'p', name: 'P', starts_on: '2026-09-01' }])).toHaveLength(1);
  });
});

describe('fetchStudySchedule is read-only and never throws', () => {
  beforeEach(() => { holder.calls = []; holder.fail = new Set(); holder.data = {}; });

  it('only selects, from exactly the three granted tables', async () => {
    await S.fetchStudySchedule('u', '2026-12-18');
    expect(new Set(holder.calls.filter((c) => c.startsWith('from:')))).toEqual(new Set(['from:planned_sessions', 'from:timetable_entries', 'from:academic_terms']));
    expect(holder.calls.filter((c) => c.startsWith('select:'))).toHaveLength(3);
  });
  it('one table missing leaves the others', async () => {
    holder.fail.add('timetable_entries');
    holder.data.academic_terms = [{ id: 't', level: 'year', name: 'Y', starts_on: '2026-08-01' }];
    const sc = await S.fetchStudySchedule('u', '2026-12-18');
    expect(sc.entries).toEqual([]);
    expect(sc.terms).toHaveLength(1);
  });
  it('a bad date is no schedule', async () => {
    expect(await S.fetchStudySchedule('u', 'nope')).toEqual(S.NO_SCHEDULE);
  });
});
