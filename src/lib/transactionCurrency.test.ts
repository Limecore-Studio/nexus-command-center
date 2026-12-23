import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });
const { resolveTransactionAmount } = await import('./transactionCurrency');
const { transactionInAccountCurrency, computeAccountBalance } = await import('./accountBalance');

// USD-based table: 1 USD = 0.9 EUR = 81 INR.
const rates = { EUR: 0.9, INR: 81, USD: 1 };

// v2 (NCC#222): choose the currency of a transaction.
describe('resolveTransactionAmount', () => {
  it('a base-currency amount is stored as typed, with no original', () => {
    expect(resolveTransactionAmount({ typed: 12.5, currency: 'EUR', baseCurrency: 'EUR', fxRates: rates })).toEqual({ amount: 12.5 });
  });
  it('a foreign amount is converted for the base and keeps what was typed', () => {
    expect(resolveTransactionAmount({ typed: 100, currency: 'USD', baseCurrency: 'EUR', fxRates: rates })).toEqual({
      amount: 90,
      originalAmount: 100,
      originalCurrency: 'USD',
    });
  });
  it('no rate, no conversion: null, never a silent 1:1', () => {
    expect(resolveTransactionAmount({ typed: 100, currency: 'USD', baseCurrency: 'EUR', fxRates: null })).toBeNull();
  });
  it('saving an edited transaction unchanged keeps its stored base amount', () => {
    const existing = { amount: 95, originalAmount: 100, originalCurrency: 'USD' };
    expect(resolveTransactionAmount({ typed: 100, currency: 'USD', baseCurrency: 'EUR', fxRates: rates, existing })).toEqual({
      amount: 95,
      originalAmount: 100,
      originalCurrency: 'USD',
    });
    // Changing the typed amount converts again.
    expect(resolveTransactionAmount({ typed: 200, currency: 'USD', baseCurrency: 'EUR', fxRates: rates, existing })?.amount).toBe(180);
  });
});

describe('accounts and foreign transactions', () => {
  const tx = { amount: 90, originalAmount: 100, originalCurrency: 'USD' };
  it('an account in the entered currency moves by exactly what was typed', () => {
    expect(transactionInAccountCurrency(tx, 'USD', 'EUR', rates)).toBe(100);
    // Even with no rates loaded at all.
    expect(transactionInAccountCurrency(tx, 'USD', 'EUR', null)).toBe(100);
  });
  it('any other account takes the base amount, converted', () => {
    expect(transactionInAccountCurrency(tx, 'EUR', 'EUR', rates)).toBe(90);
    expect(transactionInAccountCurrency(tx, 'INR', 'EUR', rates)).toBeCloseTo(8100, 6);
  });
  it('computeAccountBalance uses it', () => {
    const usd = { id: 'a', currency: 'USD', startingBalance: 1000, accountType: 'checking' } as any;
    const t = [{ id: 't', type: 'expense', accountId: 'a', ...tx }] as any;
    expect(computeAccountBalance(usd, t, rates, 'EUR').balance).toBe(900);
  });
});
