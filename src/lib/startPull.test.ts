// NCC#594 — a signed-in start fetched one thing after another, so each step
// added its own wait on a slow connection.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeClient } from '../test/fakePostgrest';

const holder = vi.hoisted(() => ({ client: null as any }));
vi.mock('./supabase', () => ({
  get supabase() {
    return holder.client;
  },
}));
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });

const { db } = await import('../db/database');
const { useWorkQualityStore } = await import('../store/useWorkQualityStore');
const { fullSync, notePulled } = await import('./cloudSync');
const { startPull } = await import('./startPull');

const FIRST = ['subjects', 'habits', 'body_metrics', 'work_quality_logs', 'braindump_entries'];
const day = '2027-01-02';
const log = { id: crypto.randomUUID(), user_id: 'u-1', date: day, rating: 4, note: null, created_at: `${day}T08:00:00Z`, updated_at: `${day}T08:00:00Z` };

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('the fetches at a signed-in start (NCC#594)', () => {
  it('are all on their way before the first one answers', async () => {
    const fake = fakeClient({});
    // No table answers until every fetch has asked.
    let open = () => {};
    const gate = new Promise<void>((r) => (open = r));
    const asked = new Set<string>();
    holder.client = {
      ...fake,
      from(table: string) {
        asked.add(table);
        const hold = (q: any): any =>
          new Proxy(q, {
            get(target, key) {
              const v = target[key];
              if (key === 'then') return (ok: any, no: any) => gate.then(() => target).then(ok, no);
              return typeof v === 'function' ? (...args: unknown[]) => hold(v.apply(target, args)) : v;
            },
          });
        return hold((fake as any).from(table));
      },
    };
    const done = startPull('u-1');
    await vi.waitFor(() => expect([...asked]).toEqual(expect.arrayContaining(FIRST)), { timeout: 500 });
    open();
    expect((await done).sort()).toEqual(
      ['body_metrics', 'braindump_entries', 'grades', 'habit_completions', 'habits', 'study_sessions', 'subjects', 'work_quality_logs'],
    );
  });

  it('one that fails is fetched again by the full sync, and the others still show', async () => {
    const fake = fakeClient(
      { work_quality_logs: [log] },
      { failWhen: (req) => (req.table === 'habit_completions' ? { code: '500', message: 'down' } : null) },
    );
    holder.client = fake;
    const pulled = await startPull('u-1');
    expect(pulled).not.toContain('habits');
    expect(pulled).not.toContain('habit_completions');
    expect(pulled).toContain('work_quality_logs');
    expect(useWorkQualityStore.getState().logs).toHaveLength(1);

    fake.requests.length = 0;
    notePulled('u-1', pulled);
    await fullSync('u-1');
    const asked = new Set(fake.requests.map((r) => r.table));
    expect(asked).toContain('habits');
    expect(asked).toContain('habit_completions');
    expect(asked).not.toContain('work_quality_logs');
    expect(asked).not.toContain('subjects');
  });

  it('one that throws does not stop the rest', async () => {
    holder.client = fakeClient({ work_quality_logs: [log] });
    vi.spyOn(db.bodyMetrics, 'toCollection').mockImplementation(() => {
      throw new Error('database');
    });
    const pulled = await startPull('u-1');
    expect(pulled).not.toContain('body_metrics');
    expect(pulled).toContain('braindump_entries');
  });
});
