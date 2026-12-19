import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });
const { limitInBase } = await import('./budgetLimit');

// USD-based table: 1 USD = 0.9 EUR = 81 INR.
const rates = { EUR: 0.9, INR: 81, USD: 1 };

// v2 (NCC#243): a budget shared with you is in its owner's currency.
describe('limitInBase', () => {
  it("shows another user's EUR limit in the viewer's INR, not as ₹400", () => {
    const shared = { monthlyLimit: 400, currency: 'EUR', ownerId: 'owner' };
    expect(limitInBase(shared, 'INR', rates, 'me')).toBeCloseTo(36000, 6);
  });
  it('leaves your own rows alone', () => {
    expect(limitInBase({ monthlyLimit: 400, currency: 'EUR', ownerId: 'me' }, 'INR', rates, 'me')).toBe(400);
    expect(limitInBase({ monthlyLimit: 400, currency: 'EUR' }, 'INR', rates, 'me')).toBe(400);
  });
  it('is the raw limit when the currency matches, is missing, or no rate is loaded', () => {
    expect(limitInBase({ monthlyLimit: 400, currency: 'INR', ownerId: 'o' }, 'INR', rates, 'me')).toBe(400);
    expect(limitInBase({ monthlyLimit: 400, ownerId: 'o' }, 'INR', rates, 'me')).toBe(400);
    expect(limitInBase({ monthlyLimit: 400, currency: 'EUR', ownerId: 'o' }, 'INR', null, 'me')).toBe(400);
  });
});
