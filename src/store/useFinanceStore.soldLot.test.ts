// NCC#515 — deleting a purchase that a sale drew from must not return its cash:
// the sale's proceeds stay, so that would create money.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });
const { db } = await import('../db/database');
const { useFinanceStore } = await import('./useFinanceStore');
const { useRecurringStore } = await import('./useRecurringStore');
const { portfolioCashBalance } = await import('../lib/portfolioCash');
const { removableCashEntries } = await import('../lib/cashEntryRemoval');

const s = () => useFinanceStore.getState();
const cash = () => portfolioCashBalance(s().portfolioCashEntries, 'EUR', null);
const offered = () => removableCashEntries(s().portfolioCashEntries, s().portfolioLots, s().stockSales, s().holdings);

/** A holding with a 10 @ 100 lot; returns ids. */
async function buy(over: object = {}) {
  const holdingId = (await s().addHolding({ ticker: 'X', assetType: 'stock', quantity: 0 } as any)) as unknown as string;
  await s().addLot({ holdingId, quantity: 10, costPerUnit: 100, costCurrency: 'EUR', ...over } as any);
  return { holdingId, lotId: s().portfolioLots.find((l) => l.holdingId === holdingId)!.id };
}
const sell = (holdingId: string, sharesSold: number) =>
  s().addStockSale({ holdingId, ticker: 'X', sharesSold, salePricePerShare: 110, currency: 'EUR', soldAt: '2026-12-01' });

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  useFinanceStore.setState({ holdings: [], portfolioLots: [], stockSales: [], portfolioCashEntries: [], transactions: [], fxRates: null });
});

describe('deleting a purchase (NCC#515)', () => {
  it.each([['fully', 10, 100], ['partly', 4, -560]])('%s sold: cash stays as it was, and the kept entry is not offered', async (_, shares, before) => {
    const { holdingId, lotId } = await buy();
    await sell(holdingId, shares);
    expect(cash()).toBe(before);
    await s().deleteLot(lotId);
    expect(cash()).toBe(before);
    expect(offered()).toEqual([]);
  });

  it('unsold: still refunded, even when another purchase of the holding was sold', async () => {
    const { holdingId } = await buy({ purchaseDate: '2026-01-01' });
    await s().addLot({ holdingId, quantity: 5, costPerUnit: 100, costCurrency: 'EUR', purchaseDate: '2026-02-01' } as any);
    const second = s().portfolioLots.find((l) => l.quantity === 5)!.id;
    await sell(holdingId, 10);
    expect(cash()).toBe(-400);
    await s().deleteLot(second);
    expect(cash()).toBe(100);
  });

  // NCC#519: the steps from the report, both ways round.
  it.each([[10, 100], [4, -560]])('deleting the holding gives the same cash as deleting the unsold purchase first (%i sold)', async (shares, after) => {
    for (const lotFirst of [true, false]) {
      await Promise.all(db.tables.map((t) => t.clear()));
      useFinanceStore.setState({ holdings: [], portfolioLots: [], stockSales: [], portfolioCashEntries: [] });
      const { holdingId } = await buy({ purchaseDate: '2026-01-01' });
      await s().addLot({ holdingId, quantity: 5, costPerUnit: 100, costCurrency: 'EUR', purchaseDate: '2026-02-01' } as any);
      await sell(holdingId, shares);
      if (lotFirst) await s().deleteLot(s().portfolioLots.find((l) => l.quantity === 5)!.id);
      await s().deleteHolding(holdingId);
      expect(cash()).toBe(after);
      expect(offered()).toEqual([]);
    }
  });

  it('after its sale was deleted: refunded', async () => {
    const { holdingId, lotId } = await buy();
    await sell(holdingId, 10);
    await s().deleteStockSale(s().stockSales[0].id);
    await s().deleteLot(lotId);
    expect(cash()).toBe(0);
  });

  it('when the sale is deleted afterwards, the kept entry can then be deleted by hand', async () => {
    const { holdingId, lotId } = await buy();
    await sell(holdingId, 10);
    await s().deleteLot(lotId);
    await s().deleteStockSale(s().stockSales[0].id);
    expect(cash()).toBe(-1000);
    expect(offered().map((e) => e.type)).toEqual(['buy']);
    await s().deletePortfolioMove(offered()[0].id);
    expect(cash()).toBe(0);
  });

  it('deleting a recurring rule with its past purchases follows the same rule', async () => {
    const rule = '11111111-1111-4111-8111-111111111111';
    const { holdingId, lotId } = await buy({ recurringRuleId: rule, purchaseDate: '2026-01-01' });
    await s().addLot({ holdingId, quantity: 5, costPerUnit: 100, costCurrency: 'EUR', recurringRuleId: rule, purchaseDate: '2026-02-01' } as any);
    // As the rule writes them: its buy entries carry its id.
    await db.portfolioCashEntries.toCollection().modify({ recurringRuleId: rule });
    await db.recurringRules.add({
      id: rule, kind: 'buy', every: 1, unit: 'month', startDate: '2026-01-01', syncStatus: 'synced', createdAt: '',
      template: { holdingId, quantity: 10, priceMode: 'fixed', price: 100, currency: 'EUR' },
    } as any);
    await sell(holdingId, 10);
    await useRecurringStore.getState().remove(rule, { deletePast: true });
    // The sold purchase's entry and the sale's; the unsold one was refunded.
    const left = await db.portfolioCashEntries.toArray();
    expect(left.map((e) => e.type).sort()).toEqual(['buy', 'sell']);
    expect(left.find((e) => e.type === 'buy')?.relatedId).toBe(lotId);
    expect(cash()).toBe(100);
  });

  it('says so before deleting', () => {
    for (const file of ['ManageLots.tsx', 'Recurring.tsx']) {
      expect(readFileSync(join(__dirname, '..', 'screens', 'finance', file), 'utf8')).toContain("t('fin.pfCash.soldNotReturned')");
    }
  });
});
