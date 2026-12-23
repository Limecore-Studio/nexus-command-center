import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeClient } from '../test/fakePostgrest';

// NCC#472 — a transaction that is no longer in a foreign currency must say so on
// the server. An upsert only changes the columns it sends, so leaving the two
// out kept the old originals, which came back on the next pull.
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

const ID = '55555555-5555-4555-8555-555555555555';
const tx = { id: ID, amount: 46, description: 'Shop', date: '2026-12-01', type: 'expense', syncStatus: 'pending', createdAt: '' };

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('pushing a transaction with no foreign amount (NCC#472)', () => {
  it('clears the originals the server had', async () => {
    const tables = { transactions: [{ id: ID, user_id: 'u-1', amount: 46, original_amount: 50, original_currency: 'USD' }] as any[] };
    holder.client = fakeClient(tables);
    await enqueue('transaction', ID, 'update', tx);
    expect((await pushQueue('u-1')).errors).toEqual([]);
    expect(tables.transactions[0]).toMatchObject({ original_amount: null, original_currency: null });
  });

  it('still uploads to a server without the columns', async () => {
    const tables: Record<string, any[]> = {};
    holder.client = fakeClient(tables, { unknownColumns: { transactions: ['original_amount', 'original_currency'] } });
    await enqueue('transaction', ID, 'update', tx);
    expect((await pushQueue('u-1')).errors).toEqual([]);
    expect(tables.transactions).toHaveLength(1);
  });
});

// NCC#509 — an edit still queued from 1.24 knows nothing of the two columns, so
// it must leave them alone. Such an item has no `originals` mark.
describe('pushing an edit queued by 1.24 (NCC#509)', () => {
  const server = () => ({ transactions: [{ id: ID, user_id: 'u-1', amount: 46, original_amount: 50, original_currency: 'USD' }] as any[] });
  const queued = (payload: object) => ({
    id: 'q-124', entityType: 'transaction' as const, entityId: ID, operation: 'update' as const,
    payload: JSON.stringify(payload), createdAt: new Date().toISOString(), owner: 'u-1',
  });

  it('keeps the originals on the server', async () => {
    const tables = server();
    holder.client = fakeClient(tables);
    await db.syncQueue.add(queued({ ...tx, description: 'Shop renamed' }));
    expect((await pushQueue('u-1')).errors).toEqual([]);
    expect(tables.transactions[0]).toMatchObject({ description: 'Shop renamed', original_amount: 50, original_currency: 'USD' });
  });

  it('is told apart by the mark this build puts on what it queues', async () => {
    await enqueue('transaction', ID, 'update', tx);
    expect((await db.syncQueue.toArray())[0].originals).toBe(true);
  });
});

