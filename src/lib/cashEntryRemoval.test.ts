// NCC#485 — a leftover portfolio cash entry can be deleted by hand, but an
// entry whose lot or sale still exists cannot: removing it would invent money.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import 'fake-indexeddb/auto';
import { removableCashEntries } from './cashEntryRemoval';
import type { PortfolioCashEntry, PortfolioCashEntryType } from '../types/finance';

// The store's sync queue listens on window.
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });
const { useFinanceStore } = await import('../store/useFinanceStore');

const e = (id: string, type: PortfolioCashEntryType, relatedId?: string, day = '01'): PortfolioCashEntry => ({
  id, type, relatedId, amount: 1, currency: 'EUR', createdAt: `2026-12-${day}T00:00:00.000Z`, syncStatus: 'synced',
});

describe('removableCashEntries', () => {
  it('offers moves and orphans, newest first, never a live buy, sale or dividend', () => {
    const rows = [
      e('dep', 'deposit', 'tx', '01'), e('wd', 'withdrawal', undefined, '05'),
      e('buy-live', 'buy', 'lot'), e('buy-orphan', 'buy', 'gone', '03'),
      e('sell-live', 'sell', 'sale'), e('sell-orphan', 'sell', 'gone', '04'),
      e('div', 'dividend', 'x'),
    ];
    expect(removableCashEntries(rows, [{ id: 'lot' }], [{ id: 'sale', holdingId: 'h', lotAllocations: [] }], [{ id: 'h' }]).map((r) => r.id))
      .toEqual(['wd', 'sell-orphan', 'buy-orphan', 'dep']);
  });

  // NCC#508, NCC#519: a sold purchase stays, and an unsold one can go.
  it('offers no buy entry that a counted sale still depends on', () => {
    const rows = [e('sold', 'buy', 'a'), e('never-sold', 'buy', 'b'), e('dep', 'deposit')];
    const sale = { id: 's', holdingId: 'gone', lotAllocations: [{ lotId: 'a', quantity: 1 }] };
    expect(removableCashEntries(rows, [], [sale], []).map((r) => r.id).sort()).toEqual(['dep', 'never-sold']);
    // A sale that names no lots (an older row) could be any of them.
    expect(removableCashEntries(rows, [], [{ id: 's', lotAllocations: [] }], []).map((r) => r.id)).toEqual(['dep']);
    // The holding still exists: only the lot that was sold from is held back.
    expect(removableCashEntries(rows, [], [{ ...sale, holdingId: 'h' }], [{ id: 'h' }]).map((r) => r.id).sort())
      .toEqual(['dep', 'never-sold']);
  });

  it('after a closed position is deleted, portfolio cash cannot be inflated', async () => {
    useFinanceStore.setState({ holdings: [], portfolioLots: [], stockSales: [], portfolioCashEntries: [], fxRates: null });
    const s = () => useFinanceStore.getState();
    const holdingId = await s().addHolding({ ticker: 'X', assetType: 'stock', quantity: 0 } as any) as unknown as string;
    await s().addLot({ holdingId, quantity: 10, costPerUnit: 100, costCurrency: 'EUR' } as any);
    await s().addLot({ holdingId, quantity: 1, costPerUnit: 100, costCurrency: 'EUR' } as any);
    await s().addStockSale({ holdingId, ticker: 'X', sharesSold: 10, salePricePerShare: 110, currency: 'EUR', soldAt: '2026-12-01' });
    await s().deleteHolding(holdingId);
    expect(removableCashEntries(s().portfolioCashEntries, s().portfolioLots, s().stockSales, s().holdings)).toEqual([]);
  });

  it('is what the Portfolio cash card deletes from', () => {
    const card = readFileSync(join(__dirname, '..', 'components', 'PortfolioCashCard.tsx'), 'utf8');
    expect(card).toContain('removableCashEntries(');
    expect(card).toContain('deletePortfolioMove');
  });
});
