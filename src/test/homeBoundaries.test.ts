// NCC#484 — a Home part whose chunk fails to load must leave only itself out,
// not take the app to the crash screen. No DOM in these tests, so this pins
// the source: every lazily loaded part, and every widget cell, sits inside a
// boundary.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dashboard = readFileSync(join(__dirname, '..', 'screens', 'Dashboard.tsx'), 'utf8');

describe('Home boundaries', () => {
  it('wraps each widget cell', () => {
    expect(dashboard).toMatch(/<Part>\s*\{widgets\[item\.id\]\(/);
  });

  it.each(['ArrangeToggle', 'ComputerAppsNote', 'WeeklyReviewCard', 'PostedTodayCard', 'WidgetControls', 'ArrangePanel'])(
    'wraps %s, which is outside the cells',
    (name) => {
      expect(dashboard).toMatch(new RegExp(`<Part>\\s*<Suspense fallback=\\{null\\}>\\s*<${name}\\b`));
    },
  );
});
