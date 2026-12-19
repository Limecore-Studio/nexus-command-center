// v2 (NCC#222) — the currency a transaction is entered in.
//
// `amount` is always the base-currency amount (budgets, the forecast and net
// worth read it). A transaction entered in another currency stores that amount
// converted at the rate of the day it is entered, and keeps what was typed in
// originalAmount / originalCurrency. See types/finance.ts.
import { convertSync } from '../api/fxRates';
import type { Transaction } from '../types/finance';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface ResolvedAmount {
  /** Base-currency amount. */
  amount: number;
  originalAmount?: number;
  originalCurrency?: string;
}

/**
 * What to store for `typed` entered in `currency`. null when a foreign amount
 * has no rate to convert it with. `existing` is the transaction being edited:
 * saving it unchanged keeps its stored base amount instead of re-converting at
 * today's rate, which would move the history.
 */
export function resolveTransactionAmount(input: {
  typed: number;
  currency: string;
  baseCurrency: string;
  fxRates: Record<string, number> | null;
  existing?: Pick<Transaction, 'amount' | 'originalAmount' | 'originalCurrency'>;
}): ResolvedAmount | null {
  const { typed, currency, baseCurrency, fxRates, existing } = input;
  if (currency === baseCurrency) return { amount: typed };
  if (existing?.originalCurrency === currency && existing.originalAmount === typed) {
    return { amount: existing.amount, originalAmount: typed, originalCurrency: currency };
  }
  const converted = convertSync(typed, currency, baseCurrency, fxRates);
  if (converted == null) return null;
  return { amount: round2(converted), originalAmount: typed, originalCurrency: currency };
}
