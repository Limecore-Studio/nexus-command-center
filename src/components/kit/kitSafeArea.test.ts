// Owner's phone check of 2.0.0: forms and sheets must clear the status bar and
// the navigation bar.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./kit.css', import.meta.url), 'utf8');

describe('forms and sheets clear the phone\'s bars', () => {
  it('full-screen forms start below the status bar', () => {
    expect(css).toMatch(/\.kit-sheet--full \{[^}]*padding-top: var\(--inset-top\)/);
  });
  it('side forms start below the status bar', () => {
    expect(css).toMatch(/\.kit-sheet--side \{[^}]*padding-top: var\(--inset-top\)/);
  });
  it('the action bar ends above the navigation bar', () => {
    expect(css).toMatch(/\.kit-sheet-bar \{[^}]*calc\(0\.75rem \+ var\(--safe-area-inset-bottom/);
  });
  it('content without an action bar ends above the navigation bar', () => {
    expect(css).toMatch(/\.kit-sheet-body:last-child \{ padding-bottom: calc\(1\.25rem \+ var\(--safe-area-inset-bottom/);
  });
});
