import { describe, it, expect, vi, beforeEach } from 'vitest';

// v1.24 (NCC#375) — percentages and decimals follow the user's language
// instead of toFixed's fixed "21.2%".
const lang = vi.hoisted(() => ({ value: 'en' }));
vi.mock('../i18n', () => ({
  default: {
    get language() {
      return lang.value;
    },
  },
}));

const { formatNumber, formatPercent, formatHours, formatMinutes } = await import('./formatters');

// Intl puts a (narrow) no-break space before % and units in some locales.
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

beforeEach(() => {
  // formatLocale prefers the device's regional tag when it shares the
  // language, so pin the device to a neutral one for both cases.
  vi.stubGlobal('navigator', { language: 'xx-XX', languages: ['xx-XX'] });
});

describe('English', () => {
  beforeEach(() => {
    lang.value = 'en';
  });
  it('percent and decimals', () => {
    expect(formatPercent(21.2)).toBe('21.2%');
    expect(formatPercent(6.666, 2)).toBe('6.67%');
    expect(formatPercent(40, 0)).toBe('40%');
    expect(formatNumber(3.4, 2)).toBe('3.40');
    expect(formatNumber(1234.5, 1)).toBe('1,234.5');
  });
  it('durations', () => {
    expect(formatMinutes(0)).toBe('0m');
    expect(formatMinutes(45)).toBe('45m');
    expect(formatMinutes(120)).toBe('2h');
    expect(formatMinutes(125)).toBe('2h 5m');
    expect(formatHours(1.5)).toBe('1.5h');
  });
});

describe('Finnish', () => {
  beforeEach(() => {
    lang.value = 'fi';
  });
  it('percent and decimals use a decimal comma and a space before %', () => {
    expect(plain(formatPercent(21.2))).toBe('21,2 %');
    expect(plain(formatPercent(6.666, 2))).toBe('6,67 %');
    expect(plain(formatNumber(3.4, 2))).toBe('3,40');
    expect(plain(formatNumber(1234.5, 1))).toBe('1 234,5');
  });
  it('durations are never "0h00"', () => {
    expect(formatMinutes(0)).not.toMatch(/h0/);
    expect(plain(formatMinutes(0))).toMatch(/^0\s?min$/);
    expect(plain(formatMinutes(125))).toMatch(/^2\s?t 5\s?min$/);
    expect(plain(formatHours(1.5))).toMatch(/^1,5\s?t$/);
  });
});
