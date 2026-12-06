import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanAll, scanFile } from '../scripts/find-hardcoded-text.mjs';

// NCC#373 — no user-visible English hardcoded in JSX. Text goes through t()
// (i18n/locales for startup screens, i18n/lazy for on-demand ones). Brand
// names and symbols are allowed in scripts/find-hardcoded-text.mjs (ALLOW);
// a deliberate exception carries `i18n-ignore` on its line or the line above.
// Run `node scripts/find-hardcoded-text.mjs` to list the hits.

const fixture = (src) => {
  const dir = mkdtempSync(join(tmpdir(), 'ncc-i18n-'));
  const file = join(dir, 'Fixture.tsx');
  writeFileSync(file, src);
  return scanFile(file).map((h) => `${h.kind} ${h.text}`);
};

describe('hardcoded JSX text', () => {
  it('src/screens and src/components have none', () => {
    expect(scanAll().map((h) => `${h.file}:${h.line} ${h.kind} ${h.text}`)).toEqual([]);
  });

  it('flags text, display attributes, prose props and literal branches', () => {
    expect(fixture(`
      export const A = ({ ok }) => (
        <div aria-label="Close sheet" className="flex gap-2">
          <h1>Dividends</h1>
          <Card subtitle="Next payment" />
          <p>{ok ? 'Saved' : 'Failed to save'}</p>
          <p>{'Loading data'}</p>
        </div>
      );
    `)).toEqual([
      '@aria-label Close sheet',
      'text Dividends',
      '@subtitle Next payment',
      'expr Saved',
      'expr Failed to save',
      'expr Loading data',
    ]);
  });

  it('allows brands, symbols, t() calls and marked exceptions', () => {
    expect(fixture(`
      export const B = ({ t }) => (
        <div className="px-2 text-sm">
          <span>CoinGecko</span>
          <span>{t('fin.pfDiv.title')}</span>
          <span>&times; · %</span>
          {/* i18n-ignore */}
          <span>Debug only</span>
        </div>
      );
    `)).toEqual([]);
  });
});
