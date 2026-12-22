// NCC#525 — bucketFinanceByWeek date-parsed every expense twice for every week.
import { describe, it, expect, vi } from 'vitest';
import * as formatters from '@/utils/formatters';
import { bucketFinanceByWeek } from './crossDomainSignals';
import type { Transaction, BudgetCategory } from '../types/finance';

const tx = (id: number, date: string, amount: number, categoryId?: string) =>
  ({ id: String(id), type: 'expense', date, amount, categoryId }) as Transaction;

const budgets = [{ id: 'food', monthlyLimit: 100 }] as BudgetCategory[];
const weeks = [new Date(2026, 10, 30), new Date(2026, 11, 7)];

describe('bucketFinanceByWeek', () => {
  it('reads each expense date once, with the same figures', () => {
    const parse = vi.spyOn(formatters, 'parseDateLocal');
    const rows = [tx(1, '2026-11-30', 20, 'food'), tx(2, '2026-12-02', 30, 'food'), tx(3, '2026-12-09', 40)];
    const out = bucketFinanceByWeek(rows, budgets, weeks);
    expect(out.map((w) => [w.weekStart, w.expenseTotal, w.budgetAdherence])).toEqual([
      ['2026-11-30', 50, 0.3],
      ['2026-12-07', 40, 0.3],
    ]);
    expect(parse).toHaveBeenCalledTimes(rows.length);
    parse.mockRestore();
  });
});
