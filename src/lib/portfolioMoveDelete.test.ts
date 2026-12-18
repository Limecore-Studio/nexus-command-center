import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeClient } from '../test/fakePostgrest';

// v2 (NCC#286) — a move to or from the portfolio is a one-sided transfer plus a
// cash entry. Deleting one used to leave the other, creating or losing money.

const holder = vi.hoisted(() => ({ client: null as any }));
vi.mock('./supabase', () => ({
  get supabase() {
    return holder.client;
  },
}));
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });

const { db } = await import('../db/database');
const { useFinanceStore } = await import('../store/useFinanceStore');
const { isPortfolioTransfer } = await import('./portfolioCash');

const deposit = { id: 't1', type: 'transfer', amount: 500, description: 'Portfolio deposit', accountId: 'a1', date: '2026-12-01', syncStatus: 'synced', createdAt: '' } as any;
const ordinary = { id: 't2', type: 'transfer', amount: 50, description: 'Rent split', accountId: 'a1', destinationAccountId: 'a2', date: '2026-12-01', syncStatus: 'synced', createdAt: '' } as any;
const cash = [
  { id: 'c1', type: 'deposit', amount: 500, currency: 'EUR', relatedId: 't1', createdAt: '', syncStatus: 'synced' },
  { id: 'c2', type: 'buy', amount: -100, currency: 'EUR', relatedId: 'lot1', createdAt: '', syncStatus: 'synced' },
] as any[];

beforeEach(async () => {
  holder.client = fakeClient({});
  await Promise.all(db.tables.map((t) => t.clear()));
  await db.transactions.bulkPut([deposit, ordinary]);
  await db.portfolioCashEntries.bulkPut(cash);
  useFinanceStore.setState({ transactions: [deposit, ordinary], portfolioCashEntries: cash, manualAssets: [] } as any);
});

describe('portfolio move pairs (NCC#286)', () => {
  it('deleting the transfer deletes its cash entry, and only that one', async () => {
    await useFinanceStore.getState().deleteTransaction('t1');
    expect((await db.portfolioCashEntries.toArray()).map((e) => e.id)).toEqual(['c2']);
    expect(useFinanceStore.getState().portfolioCashEntries.map((e) => e.id)).toEqual(['c2']);
    const deletes = (await db.syncQueue.toArray()).filter((q) => q.operation === 'delete');
    expect(deletes.map((q) => `${q.entityType}:${q.entityId}`).sort()).toEqual(['portfolio_cash_entry:c1', 'transaction:t1']);
  });

  it('deleting the cash entry deletes its transfer', async () => {
    await useFinanceStore.getState().deletePortfolioMove('c1');
    expect((await db.transactions.toArray()).map((t) => t.id)).toEqual(['t2']);
    expect((await db.portfolioCashEntries.toArray()).map((e) => e.id)).toEqual(['c2']);
  });

  it('an ordinary transfer between two accounts is deleted alone', async () => {
    await useFinanceStore.getState().deleteTransaction('t2');
    expect((await db.portfolioCashEntries.toArray()).map((e) => e.id).sort()).toEqual(['c1', 'c2']);
  });

  it('the money fields of a portfolio move cannot be edited, the description can', async () => {
    await useFinanceStore.getState().updateTransaction('t1', { amount: 999, destinationAccountId: 'a2', description: 'Top-up' });
    const row = await db.transactions.get('t1');
    expect(row?.amount).toBe(500);
    expect(row?.destinationAccountId).toBeUndefined();
    expect(row?.description).toBe('Top-up');
  });

  it('only a one-sided transfer counts as a portfolio move', () => {
    expect(isPortfolioTransfer(deposit)).toBe(true);
    expect(isPortfolioTransfer(ordinary)).toBe(false);
    expect(isPortfolioTransfer({ type: 'expense', accountId: 'a1' })).toBe(false);
  });
});
