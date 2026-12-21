import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeClient } from '../test/fakePostgrest';

// NCC#471: NCC may only READ StudyDesk's assignments and exams (registry §2).
// Deleting a course tombstones the subject and its grades, which NCC writes,
// and nothing else; the deadlines of a deleted course are not shown.
const holder = vi.hoisted(() => ({ client: null as any }));
vi.mock('./supabase', () => ({
  get supabase() {
    return holder.client;
  },
}));
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });

const { db } = await import('../db/database');
const { enqueue } = await import('../db/syncQueue');
const { pushQueue } = await import('./cloudSync');
const { fetchStudyDeadlines } = await import('./studyDeadlines');

const COURSE = '33333333-3333-4333-8333-333333333333';
const LIVE = '44444444-4444-4444-8444-444444444444';
const row = (id: string, subject_id: string) => ({ id, user_id: 'u-1', subject_id, title: id, due_date: '2026-12-22', done: false, deleted_at: null });
let tables: Record<string, any[]>;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  tables = {
    subjects: [{ id: COURSE, user_id: 'u-1', deleted_at: null }, { id: LIVE, user_id: 'u-1', deleted_at: null }],
    grades: [{ id: 'g', user_id: 'u-1', subject_id: COURSE, deleted_at: null }],
    assignments: [row('essay', COURSE), row('lab', LIVE)],
    exams: [row('final', COURSE)],
  };
  holder.client = fakeClient(tables);
});

describe('deleting a course (NCC#471)', () => {
  it('writes the subject and its grades only, never assignments or exams', async () => {
    await enqueue('course', COURSE, 'delete', { id: COURSE });
    const r = await pushQueue('u-1');
    expect(r.errors).toEqual([]);
    expect(tables.subjects[0].deleted_at).toBeTruthy();
    expect(tables.grades[0].deleted_at).toBeTruthy();
    expect([...tables.assignments, ...tables.exams].map((x) => x.deleted_at)).toEqual([null, null, null]);
    expect(holder.client.writes.map((w: any) => w.table).sort()).toEqual(['grades', 'subjects']);
  });

  it('leaves out the exams and assignments of a deleted course', async () => {
    tables.subjects[0].deleted_at = '2026-12-21T10:00:00Z';
    const list = await fetchStudyDeadlines('u-1', '2026-12-21', '2026-12-28');
    expect(list.map((d) => d.id)).toEqual(['lab']);
  });
});
