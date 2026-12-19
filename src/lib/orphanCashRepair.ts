// v2 (NCC#454) — one-time repair of portfolio cash entries that outlived what
// they belonged to.
//
// Before NCC#286 / #250 / the v1.3.2 lot rule, deleting a "Portfolio deposit"
// transfer (or a holding) left its portfolio cash entry behind, so portfolio
// cash stayed higher or lower than it should be. Entries are now removed with
// their owner; this removes the ones that were already left behind.
//
// WHAT IS REMOVED (an entry that points at something that no longer exists):
//   - a deposit / withdrawal with no account whose `relatedId` was a transfer
//     (portfolio move) that is gone;
//   - a sell whose sale is gone (deleting a sale has always removed its entry);
//   - a buy whose lot is gone, but ONLY for a user with no stock sale at all.
//     Deleting a holding that has sales deliberately keeps its buys' cash
//     spent (the sales and their proceeds stay; refunding both would create
//     money), so for such a user an orphaned buy may be intended and is left.
// NEVER touched: dividends (their relatedId is a ticker/holding key, not a
// row), adjustments, entries without a relatedId, anything whose owner still
// exists.
//
// Removal goes through the normal path (Dexie delete + a queued delete), so
// the server copy is tombstoned on the next push and other devices follow.
// Idempotent: a second run finds nothing. Once per device (a flag), so an
// entry an older build orphans later is not swept silently.
//
// Callers run it only after a pull that finished without errors (a half-pulled
// set of transactions would read as "gone"), or for a guest, who has no pull.
// Logs counts only, never amounts.
import { db } from '../db/database';
import { enqueue } from '../db/syncQueue';
import { legacyIdToUuid } from '../utils/uuid';

export const ORPHAN_CASH_FLAG = 'nexus.repair.orphanCash.v1';

export interface OrphanCashResult {
  moves: number;
  sells: number;
  buys: number;
  /** Orphaned buys left alone because the user has sales (may be intended). */
  keptBuys: number;
}

/** Both id forms count: a legacy local id reaches the server as legacyIdToUuid(id). */
function idSet(ids: string[]): Set<string> {
  const s = new Set<string>();
  for (const id of ids) {
    s.add(id);
    s.add(legacyIdToUuid(id));
  }
  return s;
}

export async function repairOrphanedCash(): Promise<OrphanCashResult | null> {
  if (localStorage.getItem(ORPHAN_CASH_FLAG)) return null;
  const [entries, txs, lots, sales] = await Promise.all([
    db.portfolioCashEntries.toArray(),
    db.transactions.toArray(),
    db.portfolioLots.toArray(),
    db.stockSales.toArray(),
  ]);
  const txIds = idSet(txs.map((t) => t.id));
  const lotIds = idSet(lots.map((l) => l.id));
  const saleIds = idSet(sales.map((s) => s.id));
  const hasSales = sales.length > 0;
  const gone = (set: Set<string>, id: string) => !set.has(id) && !set.has(legacyIdToUuid(id));

  const result: OrphanCashResult = { moves: 0, sells: 0, buys: 0, keptBuys: 0 };
  const remove: string[] = [];
  for (const e of entries) {
    if (!e.relatedId) continue;
    if ((e.type === 'deposit' || e.type === 'withdrawal') && !e.accountId && gone(txIds, e.relatedId)) {
      result.moves++;
      remove.push(e.id);
    } else if (e.type === 'sell' && gone(saleIds, e.relatedId)) {
      result.sells++;
      remove.push(e.id);
    } else if (e.type === 'buy' && gone(lotIds, e.relatedId)) {
      if (hasSales) result.keptBuys++;
      else {
        result.buys++;
        remove.push(e.id);
      }
    }
  }

  for (const id of remove) {
    await db.portfolioCashEntries.delete(id);
    await enqueue('portfolio_cash_entry', id, 'delete', { id });
  }
  localStorage.setItem(ORPHAN_CASH_FLAG, new Date().toISOString());
  if (remove.length > 0 || result.keptBuys > 0) {
    console.info(
      `[repair] orphaned portfolio cash entries removed: ${remove.length} (moves ${result.moves}, sells ${result.sells}, buys ${result.buys}); kept ${result.keptBuys} buy(s) of a user with sales`,
    );
  }
  return result;
}

/** A guest has no pull to wait for, so the repair runs at app start for them
 *  (a signed-in user's runs after a clean pull, see useSyncStore.afterPull).
 *  Reloads the finance store when something was removed. */
export async function repairForGuest(): Promise<void> {
  if (!(await (await import('./guestMode')).isGuestMode())) return;
  if (await repairOrphanedCash()) await (await import('../store/useFinanceStore')).useFinanceStore.getState().load();
}

/** repairOrphanedCash for callers that must not fail on it (a sync). */
export async function repairQuietly(): Promise<void> {
  try {
    await repairOrphanedCash();
  } catch (e) {
    console.warn('[sync] orphaned cash repair failed:', (e as Error).message);
  }
}
