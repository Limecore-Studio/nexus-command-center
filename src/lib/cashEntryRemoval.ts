// NCC#485 — which portfolio cash entries the user may delete by hand. Kept out
// of lib/portfolioCash, which the startup chunk imports.
import type { PortfolioCashEntry } from '../types/finance';

/** Deposits and withdrawals, and a buy or sale entry whose lot or sale is gone,
 *  newest first. A live lot's or sale's entry goes with it, and a dividend
 *  would be credited again, so neither is offered. Nor is a buy that a counted
 *  sale depends on (NCC#508): a deleted holding keeps every purchase once
 *  anything was sold, and an entry does not say which holding it was, so while
 *  such a sale exists no leftover buy is offered. */
export function removableCashEntries(
  entries: PortfolioCashEntry[],
  lots: { id: string }[],
  sales: { id: string; holdingId?: string; lotAllocations?: { lotId: string }[] }[],
  holdings: { id: string }[],
): PortfolioCashEntry[] {
  const lotIds = new Set(lots.map((l) => l.id));
  const saleIds = new Set(sales.map((s) => s.id));
  const held = new Set(holdings.map((h) => h.id));
  const soldFrom = new Set(sales.flatMap((s) => (s.lotAllocations ?? []).map((a) => a.lotId)));
  const soldAndDeleted = sales.some((s) => !held.has(s.holdingId ?? ''));
  return entries
    .filter((e) => {
      if (e.type === 'dividend') return false;
      if (e.type === 'sell') return !saleIds.has(e.relatedId ?? '');
      if (e.type !== 'buy') return true;
      return !soldAndDeleted && !lotIds.has(e.relatedId ?? '') && !soldFrom.has(e.relatedId ?? '');
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
