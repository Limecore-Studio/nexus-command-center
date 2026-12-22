// NCC#525 — the push notes what it sends, so the echo is recognised.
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
const { pushQueue } = await import('./cloudSync');
const { isOwnEcho } = await import('./ownWrites');

const ID = '66666666-6666-4666-8666-666666666666';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('the push notes its own writes (NCC#525)', () => {
  it('recognises the event for a row it sent, once', async () => {
    holder.client = fakeClient({});
    await enqueue('transaction', ID, 'insert', { id: ID, amount: 5, description: 'x', date: '2026-12-01', type: 'expense', createdAt: '' });
    expect((await pushQueue('u-1')).errors).toEqual([]);
    expect(isOwnEcho({ new: { id: ID } })).toBe(true);
    expect(isOwnEcho({ new: { id: ID } })).toBe(false);
  });
});
