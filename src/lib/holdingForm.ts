// v2 polish (NCC#526, NCC-3) — what the Add/Edit holding form writes, and what
// it is missing. The rules are the form's own from before: only the silent
// stops now say which field stopped them.

import type { AssetType, BondTerms, PortfolioHolding } from '../types/finance';
import { isManuallyPriced } from '../types/finance';
// v1.18.1 (NCC#144): typed amounts accept a decimal comma.
import { numberInput } from './numberInput';
import { validateTicker } from './tickerValidation';

export interface HoldingFields {
  assetType: AssetType;
  ticker: string;
  name: string;
  sectorOverride: string;
  faceValue: string;
  bondCurrency: string;
  couponRate: string;
  couponFreq: BondTerms['couponFrequency'];
  maturity: string;
  isin: string;
  manualPrice: string;
  manualCurrency: string;
  firstQty: string;
  firstPrice: string;
  firstCurrency: string;
  firstDate: string;
}

/** Translation key per field ('' when fine); `ticker` is already translated. */
export type HoldingErrors = Record<'ticker' | 'name' | 'face' | 'coupon' | 'maturity' | 'manualPrice' | 'qty' | 'price', string>;

export interface HoldingCheck {
  errors: HoldingErrors;
  ok: boolean;
  /** What to write; only meaningful when `ok`. */
  holding: Partial<PortfolioHolding> & { ticker: string; name: string; assetType: AssetType };
  /** The first purchase (adding only). */
  lot: { quantity: number; costPerUnit: number; costCurrency: string; purchaseDate?: string };
}

export function checkHolding(f: HoldingFields, editing: PortfolioHolding | null, now = () => new Date().toISOString()): HoldingCheck {
  const errors: HoldingErrors = { ticker: '', name: '', face: '', coupon: '', maturity: '', manualPrice: '', qty: '', price: '' };
  // v1.2.1 — security audit finding M. Validate before any store write
  // so a hostile / typo'd identifier never makes it into Dexie, the
  // outbox, or any URL we build downstream.
  const v = validateTicker(f.ticker);
  if (!v.ok) errors.ticker = v.error;
  if (!f.name.trim()) errors.name = 'holdingForm.errName';

  // v1.19 (NCC#204): the bond / custom fields.
  let extra: Partial<PortfolioHolding> = { bond: undefined, manualPrice: undefined, manualPriceCurrency: undefined, manualPriceAt: undefined };
  if (isManuallyPriced(f.assetType)) {
    const price = f.manualPrice.trim() ? numberInput(f.manualPrice) : undefined;
    // A custom holding is its price.
    if ((price !== undefined && !(price >= 0)) || (f.assetType === 'custom' && price === undefined)) {
      errors.manualPrice = 'holdingForm.errPrice';
    }
    const priceChanged = price !== editing?.manualPrice || f.manualCurrency !== editing?.manualPriceCurrency;
    const priceFields = {
      manualPrice: price,
      manualPriceCurrency: price !== undefined ? f.manualCurrency : undefined,
      manualPriceAt: price === undefined ? undefined : priceChanged ? now() : editing?.manualPriceAt,
    };
    extra = { ...priceFields, bond: undefined };
    if (f.assetType === 'bond') {
      const face = numberInput(f.faceValue);
      const rate = f.couponRate.trim() ? numberInput(f.couponRate) : 0;
      if (!(face > 0)) errors.face = 'holdingForm.errFace';
      if (!(rate >= 0) || rate > 100) errors.coupon = 'holdingForm.errCoupon';
      if (!f.maturity) errors.maturity = 'holdingForm.errMaturity';
      extra = {
        ...priceFields,
        bond: {
          faceValue: face, currency: f.bondCurrency, couponRate: rate,
          couponFrequency: rate > 0 ? f.couponFreq : 0, maturity: f.maturity, isin: f.isin.trim() || undefined,
        },
      };
    }
  }

  // The first purchase: without one the holding would be empty.
  const qty = numberInput(f.firstQty);
  const price = numberInput(f.firstPrice);
  if (!editing) {
    if (!qty || qty <= 0) errors.qty = 'holdingForm.errQty';
    if (isNaN(price) || price < 0) errors.price = 'holdingForm.errPrice';
  }

  return {
    errors,
    ok: !Object.values(errors).some(Boolean),
    holding: {
      ticker: f.assetType === 'crypto' ? v.normalised.toLowerCase() : v.normalised.toUpperCase(),
      name: f.name.trim(),
      assetType: f.assetType,
      sectorOverride: f.sectorOverride.trim() || undefined,
      ...extra,
    },
    lot: { quantity: qty, costPerUnit: price, costCurrency: f.firstCurrency, purchaseDate: f.firstDate || undefined },
  };
}
