// NCC#485 — a leftover portfolio cash entry can be deleted by hand, but an
// entry whose lot or sale still exists cannot: removing it would invent money.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { removableCashEntries } from './cashEntryRemoval';
import type { PortfolioCashEntry, PortfolioCashEntryType } from '../types/finance';

const e = (id: string, type: PortfolioCashEntryType, relatedId?: string, day = '01'): PortfolioCashEntry => ({
  id, type, relatedId, amount: 1, currency: 'EUR', createdAt: `2026-12-${day}T00:00:00.000Z`, syncStatus: 'synced',
});

describe('removableCashEntries', () => {
  it('offers moves and orphans, newest first, never a live buy, sale or dividend', () => {
    const rows = [
      e('dep', 'deposit', 'tx', '01'), e('wd', 'withdrawal', undefined, '05'),
      e('buy-live', 'buy', 'lot'), e('buy-orphan', 'buy', 'gone', '03'),
      e('sell-live', 'sell', 'sale'), e('sell-orphan', 'sell', 'gone', '04'),
      e('div', 'dividend', 'x'),
    ];
    expect(removableCashEntries(rows, [{ id: 'lot' }], [{ id: 'sale' }]).map((r) => r.id))
      .toEqual(['wd', 'sell-orphan', 'buy-orphan', 'dep']);
  });

  it('is what the Portfolio cash card deletes from', () => {
    const card = readFileSync(join(__dirname, '..', 'components', 'PortfolioCashCard.tsx'), 'utf8');
    expect(card).toContain('removableCashEntries(');
    expect(card).toContain('deletePortfolioMove');
  });
});
