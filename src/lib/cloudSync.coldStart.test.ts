// NCC#525 — a signed-in cold start downloaded several tables twice: once in
// App.tsx and again in the full sync that follows.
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
const { enqueue } = await import('../db/syncQueue');
const { fullSync, notePulled } = await import('./cloudSync');

const DONE = ['subjects', 'grades', 'study_sessions', 'habits', 'habit_completions', 'braindump_entries'];
let fake: ReturnType<typeof fakeClient>;
const asked = () => new Set(fake.requests.map((r) => r.table));

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  fake = fakeClient({});
  holder.client = fake;
});

describe('the full sync after a cold start (NCC#525)', () => {
  it('leaves out what was just pulled, once', async () => {
    notePulled('u-1', DONE);
    await fullSync('u-1');
    for (const table of DONE) expect(asked()).not.toContain(table);
    expect(asked()).toContain('transactions');
    expect(asked()).toContain('work_quality_logs');

    fake.requests.length = 0;
    await fullSync('u-1');
    for (const table of DONE) expect(asked()).toContain(table);
  });

  it('pulls everything after a push, and for another account', async () => {
    notePulled('u-1', DONE);
    await enqueue('transaction', crypto.randomUUID(), 'insert', { id: crypto.randomUUID(), amount: 5, description: 'x', date: '2026-12-01', type: 'expense', createdAt: '' });
    await fullSync('u-1');
    expect(asked()).toContain('habits');

    fake.requests.length = 0;
    notePulled('u-2', DONE);
    await fullSync('u-1');
    expect(asked()).toContain('habits');
  });
});
