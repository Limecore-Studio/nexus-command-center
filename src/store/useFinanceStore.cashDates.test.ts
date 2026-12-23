// 2.0.1: editing a purchase or a portfolio move keeps both sides on their day.
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });
const { db } = await import('../db/database');
const { useFinanceStore } = await import('./useFinanceStore');
const { localDateKey } = await import('../utils/formatters');

const s = () => useFinanceStore.getState();
const day = (iso: string) => localDateKey(new Date(iso));
const OLD = '2026-01-10T10:00:00.000Z';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  useFinanceStore.setState({ holdings: [], portfolioLots: [], stockSales: [], portfolioCashEntries: [], transactions: [], manualAssets: [], fxRates: null });
});

async function oldPurchase() {
  const holdingId = (await s().addHolding({ ticker: 'X', assetType: 'stock', quantity: 0 } as any)) as unknown as string;
  await s().addLot({ holdingId, quantity: 10, costPerUnit: 100, costCurrency: 'EUR' } as any);
  const entry = { ...s().portfolioCashEntries[0], createdAt: OLD };
  await db.portfolioCashEntries.put(entry);
  useFinanceStore.setState({ portfolioCashEntries: [entry] });
  await db.syncQueue.clear();
  return { lotId: s().portfolioLots[0].id, entry };
}

it('a note on an old purchase leaves its cash entry alone', async () => {
  const { lotId, entry } = await oldPurchase();
  await s().updateLot(lotId, { notes: 'hello' } as any);
  expect(s().portfolioCashEntries).toEqual([entry]);
  expect((await db.syncQueue.toArray()).filter((q) => q.entityType === 'portfolio_cash_entry')).toEqual([]);
});

it('a corrected price changes the same entry, on its own day', async () => {
  const { lotId, entry } = await oldPurchase();
  await s().updateLot(lotId, { costPerUnit: 90 } as any);
  expect(s().portfolioCashEntries).toHaveLength(1);
  expect(s().portfolioCashEntries[0]).toMatchObject({ id: entry.id, amount: -900, createdAt: OLD });
  expect(await db.portfolioCashEntries.get(entry.id)).toMatchObject({ amount: -900 });
  const queued = (await db.syncQueue.toArray()).filter((q) => q.entityType === 'portfolio_cash_entry');
  expect(queued.map((q) => [q.operation, q.entityId])).toEqual([['update', entry.id]]);
});

it('two entries left by two devices become one again', async () => {
  const { lotId, entry } = await oldPurchase();
  const twin = { ...entry, id: 'twin' };
  await db.portfolioCashEntries.put(twin);
  useFinanceStore.setState({ portfolioCashEntries: [entry, twin] });
  await s().updateLot(lotId, { costPerUnit: 90 } as any);
  expect(s().portfolioCashEntries.map((e) => e.id)).toEqual([entry.id]);
});

it('a portfolio move takes its cash entry along to a new date', async () => {
  const tx = { id: 'tx', type: 'transfer', amount: 1000, description: 'To portfolio', accountId: 'acc', date: '2026-04-15', createdAt: OLD, syncStatus: 'synced' } as any;
  const cash = { id: 'cash', type: 'deposit', amount: 1000, currency: 'EUR', relatedId: 'tx', createdAt: '2026-04-15T09:00:00.000Z', syncStatus: 'synced' } as any;
  await db.transactions.put(tx);
  await db.portfolioCashEntries.put(cash);
  useFinanceStore.setState({ transactions: [tx], portfolioCashEntries: [cash] });
  await s().updateTransaction('tx', { description: 'Renamed' });
  expect(s().portfolioCashEntries[0].createdAt).toBe(cash.createdAt);
  await s().updateTransaction('tx', { date: '2026-02-10' });
  expect(day(s().portfolioCashEntries[0].createdAt)).toBe('2026-02-10');
  expect(s().portfolioCashEntries[0]).toMatchObject({ id: 'cash', amount: 1000 });
});
