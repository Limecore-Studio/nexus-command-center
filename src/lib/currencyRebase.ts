// v1.21 (NCC#230): changing the base currency converts the amounts that are
// stored in it, at today's rate, after the user confirms (Settings).
//
// What is in the base currency, with no currency of its own: every
// transaction's `amount` (kept as its original where an account is in the old
// currency, NCC#507, NCC#518), every
// budget's `monthlyLimit`, a watchlist item's price targets (2.0.1), and the
// amount of a
// recurring `transaction` or `cash_deposit` rule (it generates transactions /
// cash deposits in the base currency). Everything else (accounts, holdings,
// lots, portfolio cash, savings goals) carries its own currency and is left
// alone.
//
// A budget shared WITH this user belongs to its owner, who set its limit in
// their own base currency; it is not ours to rewrite, so it is skipped.
//
// Order matters for the push label (cloudSyncPush stamps `currency` with the
// base currency read at drain time, after it lists the pending queue): the
// caller writes the new base currency FIRST, then applies the plan. A drain
// that lists these queue rows therefore reads the new currency too.
import { db } from '../db/database';
import { enqueue } from '../db/syncQueue';
import { convertSync } from '../api/fxRates';
import { transactionInAccountCurrency } from './accountBalance';
import type { Account, BudgetCategory, Transaction, WatchlistItem } from '../types/finance';
import type { RecurringRule } from '../types/recurring';

export interface CurrencyRebasePlan {
  from: string;
  to: string;
  /** 1 `from` in `to`. */
  rate: number;
  transactions: Transaction[];
  budgets: BudgetCategory[];
  rules: RecurringRule[];
  /** Watchlist items with a price target. */
  watchlist: WatchlistItem[];
  /** Budgets shared with this user, left as their owner set them. */
  sharedSkipped: number;
}

/** Rounded to the cent, which is how every amount is entered. */
const round2 = (n: number) => Math.round(n * 100) / 100;
/** A price: one below 1 (most altcoins) keeps its digits. */
const roundPrice = (n: number) => (n >= 1 ? round2(n) : Number(n.toPrecision(4)));

/** The rows to rewrite, already converted. Null when no rate is known for
 *  the pair (nothing must change then: a half-converted ledger is worse than
 *  an unconverted one). */
export function planCurrencyRebase(input: {
  from: string;
  to: string;
  rates: Record<string, number> | null;
  /** Every account, archived ones too: their history must not move either. */
  accounts: Pick<Account, 'id' | 'currency'>[];
  transactions: Transaction[];
  budgets: BudgetCategory[];
  rules: RecurringRule[];
  watchlist: WatchlistItem[];
  userId: string | null;
  now?: string;
}): CurrencyRebasePlan | null {
  const { from, to, rates, userId } = input;
  const rate = convertSync(1, from, to, rates);
  if (rate == null || !(rate > 0)) return null;
  const conv = (n: number) => round2(n * rate);
  const now = input.now ?? new Date().toISOString();

  // NCC#518: a row keeps one original beside `amount`, and an account moves by
  // exactly that only when it is in the account's currency. So the accounts a
  // row moves decide which figure it is.
  const currencyOf = new Map(input.accounts.map((a) => [a.id, a.currency]));

  const transactions = input.transactions.map((t): Transaction => {
    const { originalAmount, originalCurrency, ...rest } = t;
    const typed = originalCurrency && originalAmount != null ? { originalAmount, originalCurrency } : null;
    // NCC#507: `amount` is in `from`. (The server takes no negative original;
    // nothing should be negative.)
    const old = t.amount >= 0 ? { originalAmount: t.amount, originalCurrency: from } : null;
    const ids = t.type === 'transfer' ? [t.accountId, t.destinationAccountId] : [t.accountId];
    const held = ids.map((id) => currencyOf.get(id ?? ''));
    // NCC#479: typed in what becomes the base currency, so it is that amount
    // again. An account in another currency keeps what it shows right now: in
    // `from` that is the old amount exactly.
    if (typed?.originalCurrency === to) {
      const other = held.includes(from) ? from : held.find((c) => c && c !== to);
      const shows = other && old ? transactionInAccountCurrency(t, other, from, rates) : null;
      const kept = shows == null ? null : { originalAmount: round2(shows), originalCurrency: other! };
      return { ...rest, ...kept, amount: typed.originalAmount, syncStatus: 'pending' };
    }
    // The typed figure stays, unless only the old one is an account's own.
    // (A transfer between two such accounts can keep just one: the typed one.)
    const original = typed && (held.includes(typed.originalCurrency) || !held.includes(from)) ? typed : old;
    return { ...rest, ...original, amount: conv(t.amount), syncStatus: 'pending' };
  });

  let sharedSkipped = 0;
  const budgets: BudgetCategory[] = [];
  for (const b of input.budgets) {
    if (b.ownerId && b.ownerId !== userId) {
      sharedSkipped++;
      continue;
    }
    budgets.push({ ...b, monthlyLimit: conv(b.monthlyLimit) });
  }

  const rules: RecurringRule[] = [];
  for (const r of input.rules) {
    if (r.kind === 'transaction' || r.kind === 'cash_deposit') {
      rules.push({
        ...r,
        template: { ...r.template, amount: conv(r.template.amount) },
        syncStatus: 'pending',
        updatedAt: now,
      } as RecurringRule);
    }
  }

  const target = (n: number | undefined) => (n == null ? n : roundPrice(n * rate));
  const watchlist = input.watchlist
    .filter((w) => w.targetAbove != null || w.targetBelow != null)
    .map((w): WatchlistItem => ({
      ...w,
      targetAbove: target(w.targetAbove),
      targetBelow: target(w.targetBelow),
      syncStatus: 'pending',
      updatedAt: now,
    }));

  return { from, to, rate, transactions, budgets, rules, watchlist, sharedSkipped };
}

/** How many rows a change would touch, so the caller can skip the dialog
 *  when there is nothing to convert. */
export function planSize(p: Pick<CurrencyRebasePlan, 'transactions' | 'budgets' | 'rules' | 'watchlist'>): number {
  return p.transactions.length + p.budgets.length + p.rules.length + p.watchlist.length;
}

/** Writes the converted rows and queues each for push, in one Dexie
 *  transaction: either every amount converts or none does. The caller
 *  reloads the stores afterwards. */
export async function applyCurrencyRebase(plan: CurrencyRebasePlan): Promise<void> {
  await db.transaction(
    'rw',
    [db.transactions, db.budgetCategories, db.recurringRules, db.watchlistItems, db.syncQueue],
    async () => {
      if (plan.transactions.length) await db.transactions.bulkPut(plan.transactions);
      if (plan.budgets.length) await db.budgetCategories.bulkPut(plan.budgets);
      if (plan.rules.length) await db.recurringRules.bulkPut(plan.rules);
      if (plan.watchlist.length) await db.watchlistItems.bulkPut(plan.watchlist);
      for (const t of plan.transactions) await enqueue('transaction', t.id, 'update', t);
      for (const b of plan.budgets) await enqueue('budget_category', b.id, 'update', b);
      for (const r of plan.rules) await enqueue('recurring_rule', r.id, 'update', r);
      for (const w of plan.watchlist) await enqueue('watchlist_item', w.id, 'update', w);
    },
  );
}
