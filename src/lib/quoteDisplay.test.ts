import { describe, expect, it, vi } from 'vitest';

// fxRates reaches the database module, which builds the Supabase client.
vi.mock('./supabase', () => ({ supabase: {} }));
import { formatQuotePrice } from './quoteDisplay';
import { formatCurrency } from '../utils/formatters';

const q = (c: number, currency: string) => ({ quote: { c } as never, currency });

describe('formatQuotePrice (NCC#428)', () => {
  it('shows a Stockholm listing in SEK, not USD', () => {
    expect(formatQuotePrice(q(341.4, 'SEK'))).toBe(formatCurrency(341.4, 'SEK'));
    expect(formatQuotePrice(q(341.4, 'SEK'))).not.toBe(formatCurrency(341.4, 'USD'));
  });
  it('turns minor units into the major currency', () => {
    expect(formatQuotePrice(q(1250, 'GBp'))).toBe(formatCurrency(12.5, 'GBP'));
  });
  it('keeps USD quotes as they were', () => {
    expect(formatQuotePrice(q(190.12, 'USD'))).toBe(formatCurrency(190.12, 'USD'));
  });
});
