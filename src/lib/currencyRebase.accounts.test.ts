// NCC#507 — changing the base currency must not make an account in the old one
// drift with the exchange rate: the old figure is kept as the original.
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });

const { planCurrencyRebase } = await import('./currencyRebase');
const { computeAccountBalance } = await import('./accountBalance');
const { resolveTransactionAmount } = await import('./transactionCurrency');
const { db } = await import('../db/database');
const { useFinanceStore } = await import('../store/useFinanceStore');

/** Rates per USD, with 1 EUR = `eurUsd` USD and 1 GBP = 1.3 USD. */
const at = (eurUsd: number) => ({ USD: 1, EUR: 1 / eurUsd, GBP: 1 / 1.3 });
const account = (currency: string) => ({ id: 'a', name: 'A', accountType: 'checking', currency, startingBalance: 1000 }) as any;
const tx = (over: object = {}) =>
  ({ id: 't', type: 'expense', accountId: 'a', description: 'x', date: '2026-12-01', createdAt: '', syncStatus: 'synced', amount: 200, ...over }) as any;
const rebase = (from: string, to: string, t: any, eurUsd: number) =>
  planCurrencyRebase({ from, to, rates: at(eurUsd), transactions: [t], budgets: [], rules: [], userId: 'u' })!.transactions[0];
const balance = (currency: string, t: any, base: string, eurUsd: number) =>
  computeAccountBalance(account(currency), [t], at(eurUsd), base).balance;

describe('base currency change and account balances (NCC#507)', () => {
  it('an account in the old base does not move with the rate', () => {
    const after = rebase('EUR', 'USD', tx(), 1.1);
    expect(after).toMatchObject({ amount: 220, originalAmount: 200, originalCurrency: 'EUR' });
    expect([balance('EUR', after, 'USD', 1.1), balance('EUR', after, 'USD', 1.2)]).toEqual([800, 800]);
  });

  it('an account in the new base moves by the converted amount, a third one as it did that day', () => {
    const after = rebase('EUR', 'USD', tx(), 1.1);
    expect(balance('USD', after, 'USD', 1.2)).toBe(780);
    expect(balance('GBP', after, 'USD', 1.1)).toBeCloseTo(balance('GBP', tx(), 'EUR', 1.1), 2);
  });

  it('EUR to USD to EUR with the rate moving gives back the exact amounts', () => {
    const back = rebase('USD', 'EUR', rebase('EUR', 'USD', tx(), 1.1), 1.2);
    expect(back.amount).toBe(200);
    expect(back.originalCurrency).toBeUndefined();
    expect(balance('EUR', back, 'EUR', 1.3)).toBe(800);
    const loose = tx({ accountId: undefined, amount: 33.33 });
    expect(rebase('USD', 'EUR', rebase('EUR', 'USD', loose, 1.1), 1.2).amount).toBe(33.33);
  });

  it('a row typed in the new base survives the round trip too', () => {
    const typed = tx({ amount: 46, originalAmount: 50, originalCurrency: 'USD' });
    const back = rebase('USD', 'EUR', rebase('EUR', 'USD', typed, 1.1), 1.1);
    expect(balance('USD', back, 'EUR', 1.2)).toBe(950);
  });

  it('budgets and base-currency totals still convert', () => {
    const plan = planCurrencyRebase({
      from: 'EUR', to: 'USD', rates: at(1.1), transactions: [tx(), tx({ id: 'u', amount: 100 })],
      budgets: [{ id: 'b', name: 'b', monthlyLimit: 500, createdAt: '' }], rules: [], userId: 'u',
    })!;
    expect(plan.transactions.reduce((sum, t) => sum + t.amount, 0)).toBe(330);
    expect(plan.budgets[0].monthlyLimit).toBe(550);
  });

  it('saving a converted row unchanged keeps both amounts', () => {
    const after = rebase('EUR', 'USD', tx(), 1.1);
    expect(resolveTransactionAmount({ typed: 200, currency: 'EUR', baseCurrency: 'USD', fxRates: at(1.2), existing: after }))
      .toEqual({ amount: 220, originalAmount: 200, originalCurrency: 'EUR' });
  });

  it('renaming a converted portfolio move keeps its originals', async () => {
    const move = rebase('EUR', 'USD', tx({ type: 'transfer' }), 1.1);
    await db.transactions.put(move);
    useFinanceStore.setState({ transactions: [move] });
    // What the edit sheet sends for a move: no originals.
    await useFinanceStore.getState().updateTransaction('t', {
      amount: 200, originalAmount: undefined, originalCurrency: undefined, description: 'renamed',
    });
    expect(await db.transactions.get('t')).toMatchObject({ description: 'renamed', amount: 220, originalAmount: 200, originalCurrency: 'EUR' });
  });
});
