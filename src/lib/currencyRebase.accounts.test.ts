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
/** `currency`: the currency of the account the row is on. */
const rebase = (from: string, to: string, t: any, eurUsd: number, currency = 'EUR') =>
  planCurrencyRebase({ from, to, rates: at(eurUsd), accounts: [account(currency)], transactions: [t], budgets: [], rules: [], watchlist: [], userId: 'u' })!.transactions[0];
const balance = (currency: string, t: any, base: string, eurUsd: number) =>
  computeAccountBalance(account(currency), [t], at(eurUsd), base).balance;

describe('base currency change and account balances (NCC#507)', () => {
  it('an account in the old base does not move with the rate', () => {
    const after = rebase('EUR', 'USD', tx(), 1.1);
    expect(after).toMatchObject({ amount: 220, originalAmount: 200, originalCurrency: 'EUR' });
    expect([balance('EUR', after, 'USD', 1.1), balance('EUR', after, 'USD', 1.2)]).toEqual([800, 800]);
  });

  it('an account in the new base moves by the converted amount, a third one as it did that day', () => {
    expect(balance('USD', rebase('EUR', 'USD', tx(), 1.1, 'USD'), 'USD', 1.2)).toBe(780);
    const third = rebase('EUR', 'USD', tx(), 1.1, 'GBP');
    expect(balance('GBP', third, 'USD', 1.1)).toBeCloseTo(balance('GBP', tx(), 'EUR', 1.1), 2);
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
    const back = rebase('USD', 'EUR', rebase('EUR', 'USD', typed, 1.1, 'USD'), 1.1, 'USD');
    expect(balance('USD', back, 'EUR', 1.2)).toBe(950);
  });

  it('budgets and base-currency totals still convert', () => {
    const plan = planCurrencyRebase({
      from: 'EUR', to: 'USD', rates: at(1.1), accounts: [account('EUR')], transactions: [tx(), tx({ id: 'u', amount: 100 })],
      budgets: [{ id: 'b', name: 'b', monthlyLimit: 500, createdAt: '' }], rules: [], watchlist: [], userId: 'u',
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

// NCC#518 — a row keeps one original. It has to be the figure in the currency
// of the account the row moves, whatever currency it was typed in.
const usd50 = { amount: 46, originalAmount: 50, originalCurrency: 'USD' };
const gbp50 = { amount: 58, originalAmount: 50, originalCurrency: 'GBP' };
const acct = (id: string, currency: string) => ({ ...account(currency), id });
const step = (from: string, to: string, rows: any[], accounts: any[], eurUsd: number) =>
  planCurrencyRebase({ from, to, rates: at(eurUsd), accounts, transactions: rows, budgets: [], rules: [], watchlist: [], userId: 'u' })!.transactions;
const balances = (rows: any[], accounts: any[], base: string, eurUsd: number) =>
  accounts.map((a) => +computeAccountBalance(a, rows, at(eurUsd), base).balance.toFixed(2));

describe('rows typed in another currency than their account (NCC#518)', () => {
  it.each([
    ['50 USD on a EUR account', 'EUR', tx(usd50)],
    ['50 GBP on a EUR account', 'EUR', tx(gbp50)],
    ['50 USD on a USD account', 'USD', tx(usd50)],
    ['50 GBP on a GBP account', 'GBP', tx(gbp50)],
    ['50 USD on a GBP account', 'GBP', tx(usd50)],
    ['a portfolio deposit', 'EUR', tx({ type: 'transfer' })],
    ['a portfolio withdrawal', 'EUR', tx({ type: 'transfer', accountId: undefined, destinationAccountId: 'a' })],
  ])('%s: the account stays exact, there, back and through a third currency', (_, currency, row) => {
    const accounts = [account(currency)];
    const before = balances([row], accounts, 'EUR', 1.1);
    const inUsd = step('EUR', 'USD', [row], accounts, 1.1);
    const inGbp = step('USD', 'GBP', inUsd, accounts, 1.2);
    expect([
      balances(inUsd, accounts, 'USD', 1.1),
      balances(inUsd, accounts, 'USD', 1.2),
      balances(inGbp, accounts, 'GBP', 1.25),
      balances(step('GBP', 'EUR', inGbp, accounts, 1.25), accounts, 'EUR', 1.3),
      balances(step('USD', 'EUR', inUsd, accounts, 1.2), accounts, 'EUR', 1.3),
    ]).toEqual(Array(5).fill(before));
  });

  it('typed in the new base: the account figure becomes the original', () => {
    const there = rebase('EUR', 'USD', tx(usd50), 1.1);
    expect(there).toMatchObject({ amount: 50, originalAmount: 46, originalCurrency: 'EUR' });
    // On the way back the 46 is exact again; the typed 50 USD has no slot left.
    const back = rebase('USD', 'EUR', there, 1.2);
    expect([back.amount, back.originalAmount]).toEqual([46, undefined]);
    // Saving the converted row unchanged keeps both.
    expect(resolveTransactionAmount({ typed: 46, currency: 'EUR', baseCurrency: 'USD', fxRates: at(1.2), existing: there }))
      .toEqual({ amount: 50, originalAmount: 46, originalCurrency: 'EUR' });
  });

  it('a transfer between a USD and a EUR account keeps both sides', () => {
    const accounts = [acct('a', 'USD'), acct('b', 'EUR')];
    const row = tx({ ...usd50, type: 'transfer', destinationAccountId: 'b' });
    const before = balances([row], accounts, 'EUR', 1.1);
    expect(before).toEqual([950, 1046]);
    const there = step('EUR', 'USD', [row], accounts, 1.1);
    expect(balances(there, accounts, 'USD', 1.2)).toEqual(before);
    expect(balances(step('USD', 'EUR', there, accounts, 1.2), accounts, 'EUR', 1.3)).toEqual(before);
  });

  it('a row with no account is converted as before', () => {
    const loose = tx({ ...usd50, accountId: undefined });
    const there = rebase('EUR', 'USD', loose, 1.1);
    expect([there.amount, there.originalAmount]).toEqual([50, undefined]);
  });

  it('every account shows the same right after each change as right before it', () => {
    const accounts = [acct('e', 'EUR'), acct('u', 'USD'), acct('g', 'GBP')];
    let rows = [
      tx({ id: '1', accountId: 'e', ...usd50 }),
      tx({ id: '2', accountId: 'e', ...gbp50 }),
      tx({ id: '3', accountId: 'u', ...usd50 }),
      tx({ id: '4', accountId: 'g', ...gbp50 }),
      tx({ id: '5', accountId: 'e', amount: 200 }),
      tx({ id: '6', accountId: 'u', amount: 100, type: 'income' }),
      tx({ id: '7', accountId: 'e', destinationAccountId: 'u', amount: 80, type: 'transfer' }),
      tx({ id: '8', accountId: undefined, amount: 33.33 }),
    ];
    let base = 'EUR';
    for (const [to, eurUsd] of [['USD', 1.1], ['GBP', 1.2], ['EUR', 1.25], ['USD', 1.15], ['EUR', 1.3]] as const) {
      const before = balances(rows, accounts, base, eurUsd);
      rows = step(base, to, rows, accounts, eurUsd);
      base = to;
      balances(rows, accounts, base, eurUsd).forEach((b, i) => expect(Math.abs(b - before[i]), `${accounts[i].currency} at ${to}: ${before[i]} -> ${b}`).toBeLessThanOrEqual(0.02));
    }
  });
});

