// NCC#526 (NCC-3): the form changed, what it writes did not.
import { describe, it, expect } from 'vitest';
import { checkHolding, type HoldingFields } from './holdingForm';
import type { PortfolioHolding } from '../types/finance';

const base: HoldingFields = {
  assetType: 'stock', ticker: ' aapl ', name: ' Apple ', sectorOverride: ' ', faceValue: '100', bondCurrency: 'EUR',
  couponRate: '', couponFreq: 1, maturity: '', isin: '', manualPrice: '', manualCurrency: 'EUR',
  firstQty: '1,5', firstPrice: '190.25', firstCurrency: 'USD', firstDate: '2026-12-01',
};
const none = { bond: undefined, manualPrice: undefined, manualPriceCurrency: undefined, manualPriceAt: undefined };
const now = () => '2026-12-23T00:00:00.000Z';

describe('checkHolding', () => {
  it('writes a stock as before: upper-case ticker, trimmed, first purchase', () => {
    const c = checkHolding(base, null, now);
    expect(c.ok).toBe(true);
    expect(c.holding).toStrictEqual({ ticker: 'AAPL', name: 'Apple', assetType: 'stock', sectorOverride: undefined, ...none });
    expect(c.lot).toStrictEqual({ quantity: 1.5, costPerUnit: 190.25, costCurrency: 'USD', purchaseDate: '2026-12-01' });
  });

  it('lower-cases a CoinGecko id and leaves an empty date out', () => {
    const c = checkHolding({ ...base, assetType: 'crypto', ticker: 'Bitcoin', firstDate: '' }, null, now);
    expect(c.holding.ticker).toBe('bitcoin');
    expect(c.lot.purchaseDate).toBeUndefined();
  });

  it('writes a bond with its terms and an entered market price', () => {
    const c = checkHolding(
      { ...base, assetType: 'bond', ticker: 'de-2034', couponRate: '2,5', couponFreq: 2, maturity: '2034-01-15', isin: ' X ', manualPrice: '98,5' },
      null, now,
    );
    expect(c.holding.bond).toStrictEqual({ faceValue: 100, currency: 'EUR', couponRate: 2.5, couponFrequency: 2, maturity: '2034-01-15', isin: 'X' });
    expect(c.holding).toMatchObject({ ticker: 'DE-2034', manualPrice: 98.5, manualPriceCurrency: 'EUR', manualPriceAt: now() });
  });

  it('keeps the price date of an edit that left the price alone', () => {
    const editing = { manualPrice: 10, manualPriceCurrency: 'EUR', manualPriceAt: '2026-01-01T00:00:00.000Z' } as PortfolioHolding;
    const f = { ...base, assetType: 'custom' as const, manualPrice: '10', firstQty: '', firstPrice: '' };
    expect(checkHolding(f, editing, now).holding.manualPriceAt).toBe('2026-01-01T00:00:00.000Z');
    expect(checkHolding({ ...f, manualPrice: '11' }, editing, now).holding.manualPriceAt).toBe(now());
    // Editing never asks for a first purchase.
    expect(checkHolding(f, editing, now).ok).toBe(true);
  });

  it('names every field that stopped it', () => {
    const c = checkHolding({ ...base, ticker: '', name: '', firstQty: '0', firstPrice: '' }, null, now);
    expect(c.ok).toBe(false);
    expect(c.errors.ticker).not.toBe('');
    expect(c.errors).toMatchObject({ name: 'holdingForm.errName', qty: 'holdingForm.errQty', price: 'holdingForm.errPrice' });
    const bond = checkHolding({ ...base, assetType: 'bond', faceValue: '0', couponRate: '101' }, null, now);
    expect(bond.errors).toMatchObject({ face: 'holdingForm.errFace', coupon: 'holdingForm.errCoupon', maturity: 'holdingForm.errMaturity' });
    expect(checkHolding({ ...base, assetType: 'custom' }, null, now).errors.manualPrice).toBe('holdingForm.errPrice');
  });
});
