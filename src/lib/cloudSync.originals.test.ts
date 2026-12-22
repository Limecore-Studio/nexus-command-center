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
