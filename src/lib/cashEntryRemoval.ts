// NCC#485 — which portfolio cash entries the user may delete by hand. Kept out
// of lib/portfolioCash, which the startup chunk imports.
import type { PortfolioCashEntry } from '../types/finance';
import { soldLotIds } from './stockSaleFifo';

/** Deposits and withdrawals, and a buy or sale entry whose lot or sale is gone,
 *  newest first. A live lot's or sale's entry goes with it, and a dividend
 *  would be credited again, so neither is offered. Nor is a buy that a counted
 *  sale drew from (NCC#508). The sale names its lots, so the other purchases of
 *  a deleted holding can be removed (NCC#519); only while a sale of a deleted
 *  holding names none is no leftover buy offered, as it could be any of them. */
export function removableCashEntries(
  entries: PortfolioCashEntry[],
  lots: { id: string }[],
  sales: { id: string; holdingId?: string; lotAllocations?: { lotId: string }[] }[],
  holdings: { id: string }[],
): PortfolioCashEntry[] {
  const lotIds = new Set(lots.map((l) => l.id));
  const saleIds = new Set(sales.map((s) => s.id));
  const held = new Set(holdings.map((h) => h.id));
  const soldFrom = soldLotIds(sales);
  const unclearSale = sales.some((s) => !held.has(s.holdingId ?? '') && !s.lotAllocations?.length);
  return entries
    .filter((e) => {
      if (e.type === 'dividend') return false;
      if (e.type === 'sell') return !saleIds.has(e.relatedId ?? '');
      if (e.type !== 'buy') return true;
      return !unclearSale && !lotIds.has(e.relatedId ?? '') && !soldFrom.has(e.relatedId ?? '');
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
