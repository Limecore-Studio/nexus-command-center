import { describe, expect, it } from 'vitest';
import { currencyOptions, formatMoney, isSupportedCurrency } from './currencies';
import { formatCurrency } from '../utils/formatters';

/** Intl separates with several kinds of space. */
const plain = (s: string) => s.replace(/\s/g, ' ');

describe('the CFA francs (NCC#572)', () => {
  it('can be picked, under their local names', () => {
    expect(isSupportedCurrency('XOF')).toBe(true);
    expect(isSupportedCurrency('XAF')).toBe(true);
    expect(currencyOptions('fr').filter((o) => ['XOF', 'XAF'].includes(o.code))).toHaveLength(2);
  });

  it('are written without decimals, whatever the caller asks for', () => {
    expect(plain(formatMoney(12500, 'XOF', { locale: 'fr' }))).toBe('12 500 F CFA');
    expect(plain(formatMoney(12500.4, 'XAF', { locale: 'fr' }))).toBe('12 500 FCFA');
    expect(plain(formatMoney(500, 'XOF', { locale: 'fr', min: 2, max: 2 }))).toBe('500 F CFA');
    expect(formatCurrency(12500, 'XOF')).not.toContain('.00');
  });
});

it('other currencies keep their two decimals', () => {
  expect(formatMoney(12500, 'EUR')).toBe('€12,500.00');
  expect(formatMoney(12500, 'EUR', { min: 0, max: 0 })).toBe('€12,500');
});
