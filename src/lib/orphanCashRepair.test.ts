import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeClient } from '../test/fakePostgrest';

// v2 (NCC#454): the one-time repair of portfolio cash entries whose owner is gone.

const holder = vi.hoisted(() => ({ client: null as any }));
vi.mock('./supabase', () => ({
  get supabase() {
    return holder.client;
  },
}));
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });

const { db } = await import('../db/database');
const { repairOrphanedCash, ORPHAN_CASH_FLAG } = await import('./orphanCashRepair');

const cash = (o: object) => ({ currency: 'EUR', amount: 100, createdAt: '', syncStatus: 'synced', ...o }) as any;

async function seed(withSale = false) {
  await db.transactions.put({ id: 'tx-live', type: 'transfer', amount: 5, description: 'x', date: '2026-01-01', syncStatus: 'synced', createdAt: '' } as any);
  await db.portfolioLots.put({ id: 'lot-live', holdingId: 'h', quantity: 1, costPerUnit: 1, costCurrency: 'EUR', syncStatus: 'synced', createdAt: '' } as any);
  if (withSale) await db.stockSales.put({ id: 'sale-live', holdingId: 'h', syncStatus: 'synced', createdAt: '' } as any);
  await db.portfolioCashEntries.bulkPut([
    cash({ id: 'move-ok', type: 'deposit', relatedId: 'tx-live' }),
    cash({ id: 'move-orphan', type: 'deposit', relatedId: 'tx-gone' }),
    cash({ id: 'wd-orphan', type: 'withdrawal', relatedId: 'tx-gone2' }),
    cash({ id: 'acct-deposit', type: 'deposit', accountId: 'acc', relatedId: 'tx-gone3' }), // account-based: not a move
    cash({ id: 'buy-ok', type: 'buy', relatedId: 'lot-live' }),
    cash({ id: 'buy-orphan', type: 'buy', relatedId: 'lot-gone' }),
    cash({ id: 'sell-orphan', type: 'sell', relatedId: 'sale-gone' }),
    cash({ id: 'dividend', type: 'dividend', relatedId: 'div:ABC:2026-01-01' }),
    cash({ id: 'plain-deposit', type: 'deposit' }),
    cash({ id: 'adjust', type: 'adjust', relatedId: 'whatever' }),
  ]);
}

const ids = async () => (await db.portfolioCashEntries.toArray()).map((e) => e.id).sort();

beforeEach(async () => {
  holder.client = fakeClient({});
  await Promise.all(db.tables.map((t) => t.clear()));
  localStorage.removeItem(ORPHAN_CASH_FLAG);
});

describe('repairOrphanedCash (NCC#454)', () => {
  it('removes entries whose transfer, lot or sale is gone, and only those', async () => {
    await seed();
    const r = await repairOrphanedCash();
    expect(r).toEqual({ moves: 2, sells: 1, buys: 1, keptBuys: 0 });
    expect(await ids()).toEqual(['acct-deposit', 'adjust', 'buy-ok', 'dividend', 'move-ok', 'plain-deposit']);
  });

  it('removes through the sync queue so the server copy goes too', async () => {
    await seed();
    await repairOrphanedCash();
    const deletes = (await db.syncQueue.toArray()).filter((q) => q.entityType === 'portfolio_cash_entry' && q.operation === 'delete');
    expect(deletes.map((q) => q.entityId).sort()).toEqual(['buy-orphan', 'move-orphan', 'sell-orphan', 'wd-orphan']);
  });

  it('is idempotent and runs once per device', async () => {
    await seed();
    await repairOrphanedCash();
    const queued = (await db.syncQueue.count());
    expect(await repairOrphanedCash()).toBeNull();
    expect(await db.syncQueue.count()).toBe(queued);
    // Even with the flag cleared, a second pass has nothing left to remove.
    localStorage.removeItem(ORPHAN_CASH_FLAG);
    expect(await repairOrphanedCash()).toEqual({ moves: 0, sells: 0, buys: 0, keptBuys: 0 });
  });

  it('keeps orphaned buys for a user with sales (deleting a sold holding keeps its buys on purpose)', async () => {
    await seed(true);
    const r = await repairOrphanedCash();
    expect(r).toEqual({ moves: 2, sells: 1, buys: 0, keptBuys: 1 });
    expect(await ids()).toContain('buy-orphan');
  });

  it('logs counts only, never amounts', async () => {
    await seed();
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    await repairOrphanedCash();
    const line = String(info.mock.calls[0]?.[0]);
    expect(line).toContain('removed: 4');
    expect(line).not.toMatch(/100|EUR/);
    info.mockRestore();
  });

  it('does nothing and sets the flag when there is nothing to repair', async () => {
    expect(await repairOrphanedCash()).toEqual({ moves: 0, sells: 0, buys: 0, keptBuys: 0 });
    expect(localStorage.getItem(ORPHAN_CASH_FLAG)).toBeTruthy();
  });
});
