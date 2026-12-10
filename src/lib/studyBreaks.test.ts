import { describe, it, expect, beforeEach, vi } from 'vitest';

// v1.24 (NCC#379, StudyDesk#365): NCC reads StudyDesk's `study_breaks`
// read-only, skips tombstones, unions them with the manual Studies breaks for
// the score only, and degrades silently when the table is missing or the read
// fails.

type Result = { data: unknown; error: null | { message: string; code?: string } };
const h = vi.hoisted(() => ({
  result: { data: [], error: null } as Result,
  throws: false,
  calls: [] as string[],
}));

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const chain = {
        select(cols: string) {
          h.calls.push(`${table} select ${cols}`);
          return chain;
        },
        eq(c: string, v: string) {
          h.calls.push(`eq ${c}=${v}`);
          return chain;
        },
        is(c: string, v: null) {
          h.calls.push(`is ${c}=${v}`);
          return chain;
        },
        order() {
          return chain;
        },
        limit() {
          if (h.throws) return Promise.reject(new TypeError('Failed to fetch'));
          return Promise.resolve(h.result);
        },
        // Read-only: any write would show up here.
        insert: () => h.calls.push('WRITE insert'),
        update: () => h.calls.push('WRITE update'),
        upsert: () => h.calls.push('WRITE upsert'),
        delete: () => h.calls.push('WRITE delete'),
      };
      return chain;
    },
  },
}));

const { parseStudyBreakRows, fetchStudyBreaks, withStudyDeskBreaks, studyDeskBreakFor } = await import('./studyBreaks');
const { useStudyBreaksStore } = await import('../store/useStudyBreaksStore');
const { breakDaysOfWeek, sanitiseLifeProfile, STUDENT_PROFILE } = await import('./lifeProfile');

const row = (id: string, start: string, end: string, extra: Record<string, unknown> = {}) => ({
  id, name: `Break ${id}`, start_date: start, end_date: end, deleted_at: null, ...extra,
});

beforeEach(() => {
  h.result = { data: [], error: null };
  h.throws = false;
  h.calls = [];
  useStudyBreaksStore.setState({ userId: null, breaks: [] });
});

describe('parseStudyBreakRows', () => {
  it('skips tombstones, undated and back-to-front rows, and sorts by start', () => {
    const out = parseStudyBreakRows([
      row('b', '2027-06-01', '2027-08-15'),
      row('a', '2027-02-22', '2027-02-26'),
      row('gone', '2027-03-01', '2027-03-05', { deleted_at: '2027-01-01T00:00:00Z' }),
      row('bad', '2027-04-10', '2027-04-01'),
      row('nodate', '', '2027-04-01'),
    ]);
    expect(out.map((b) => b.id)).toEqual(['a', 'b']);
    expect(out[0]).toEqual({ id: 'a', name: 'Break a', from: '2027-02-22', to: '2027-02-26' });
  });
});

describe('fetchStudyBreaks', () => {
  it("selects the contract's columns for this user, excluding tombstones, and never writes", async () => {
    h.result = { data: [row('a', '2027-02-22', '2027-02-26')], error: null };
    const out = await fetchStudyBreaks('u1');
    expect(out).toHaveLength(1);
    expect(h.calls).toEqual([
      'study_breaks select id,name,start_date,end_date,deleted_at',
      'eq user_id=u1',
      'is deleted_at=null',
    ]);
  });

  it('a missing table (older server) reads as none, without a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.result = { data: null, error: { message: 'Could not find the table', code: 'PGRST205' } };
    expect(await fetchStudyBreaks('u1')).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('offline or any other failure reads as none, and does not throw', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.throws = true;
    expect(await fetchStudyBreaks('u1')).toEqual([]);
    h.throws = false;
    h.result = { data: null, error: { message: 'permission denied', code: '42501' } };
    expect(await fetchStudyBreaks('u1')).toEqual([]);
    warn.mockRestore();
  });
});

describe('withStudyDeskBreaks', () => {
  const profile = sanitiseLifeProfile({ ...STUDENT_PROFILE, breaks: [{ domain: 'fitness', from: '2027-02-22', to: '2027-02-28' }] });
  const sd = parseStudyBreakRows([row('w', '2027-02-22', '2027-02-28')]);

  it('a StudyDesk break covers its days for Studies, alongside the manual breaks', () => {
    const scored = withStudyDeskBreaks(profile, sd);
    expect(breakDaysOfWeek(scored, 'studies', '2027-02-22')).toEqual(Array(7).fill(true));
    expect(breakDaysOfWeek(scored, 'fitness', '2027-02-22')).toEqual(Array(7).fill(true));
    expect(breakDaysOfWeek(profile, 'studies', '2027-02-22')).toEqual(Array(7).fill(false));
  });

  it('never changes the stored profile', () => {
    const before = JSON.stringify(profile);
    withStudyDeskBreaks(profile, sd);
    expect(JSON.stringify(profile)).toBe(before);
    expect(withStudyDeskBreaks(profile, [])).toBe(profile);
  });

  it('shows the current break, else the next one', () => {
    const list = parseStudyBreakRows([row('a', '2027-02-22', '2027-02-26'), row('b', '2027-06-01', '2027-08-15')]);
    expect(studyDeskBreakFor(list, '2027-02-24')?.id).toBe('a');
    expect(studyDeskBreakFor(list, '2027-03-01')?.id).toBe('b');
    expect(studyDeskBreakFor(list, '2027-09-01')).toBeNull();
  });
});

describe('useStudyBreaksStore', () => {
  it("an account switch drops the previous account's breaks before reading", async () => {
    h.result = { data: [row('a', '2027-02-22', '2027-02-26')], error: null };
    await useStudyBreaksStore.getState().load('u1');
    expect(useStudyBreaksStore.getState().breaks).toHaveLength(1);

    h.result = { data: null, error: { message: 'down' } };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await useStudyBreaksStore.getState().load('u2');
    warn.mockRestore();
    expect(useStudyBreaksStore.getState()).toMatchObject({ userId: 'u2', breaks: [] });

    await useStudyBreaksStore.getState().load(null);
    expect(useStudyBreaksStore.getState()).toMatchObject({ userId: null, breaks: [] });
  });
});
