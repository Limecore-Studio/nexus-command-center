// NCC#485 — which portfolio cash entries the user may delete by hand. Kept out
// of lib/portfolioCash, which the startup chunk imports.
import type { PortfolioCashEntry } from '../types/finance';

/** Deposits and withdrawals, and a buy or sale entry whose lot or sale is gone,
 *  newest first. A live lot's or sale's entry goes with it, and a dividend
 *  would be credited again, so neither is offered. */
export function removableCashEntries(
  entries: PortfolioCashEntry[],
  lots: { id: string }[],
  sales: { id: string }[],
): PortfolioCashEntry[] {
  const lotIds = new Set(lots.map((l) => l.id));
  const saleIds = new Set(sales.map((s) => s.id));
  return entries
    .filter((e) => {
      if (e.type === 'dividend') return false;
      if (e.type === 'buy') return !lotIds.has(e.relatedId ?? '');
      if (e.type === 'sell') return !saleIds.has(e.relatedId ?? '');
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
