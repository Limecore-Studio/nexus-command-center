// v2 (NCC#243) — a budget shared with you carries the currency its owner set
// the limit in (`budget_categories.currency`, pushed since NCC#228). Your own
// budgets are always in your base currency (a base-currency change converts
// them, NCC#230), so only another user's row is converted for display.
import type { BudgetCategory } from '../types/finance';
import { convertSync } from '../api/fxRates';

/** The row's limit in `baseCurrency`. Falls back to the raw number when the
 *  row has no currency or no rate is loaded (what was shown before). */
export function limitInBase(
  cat: Pick<BudgetCategory, 'monthlyLimit' | 'currency' | 'ownerId'>,
  baseCurrency: string,
  fxRates: Record<string, number> | null,
  userId: string | null | undefined,
): number {
  const foreign = Boolean(cat.ownerId) && Boolean(userId) && cat.ownerId !== userId;
  if (!foreign || !cat.currency || cat.currency === baseCurrency) return cat.monthlyLimit;
  return convertSync(cat.monthlyLimit, cat.currency, baseCurrency, fxRates) ?? cat.monthlyLimit;
}
