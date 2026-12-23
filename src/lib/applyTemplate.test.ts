import { describe, it, expect } from 'vitest';
import { applyTemplate } from './templates';

// A template's amount is in the base currency: a currency picked before it must
// not stay, or 25 EUR would be saved as 25 USD.
describe('applyTemplate', () => {
  it('drops the picked currency', () => {
    const form = { type: 'expense' as const, amount: '', description: '', categoryId: 'old', currency: 'USD', notes: 'n' };
    const out = applyTemplate(form, { id: 't', type: 'expense', amount: 25, description: 'Lidl', frequency: 2, lastUsed: '2026-12-01' });
    expect(out).toEqual({ ...form, amount: '25', description: 'Lidl', currency: '' });
  });
});
