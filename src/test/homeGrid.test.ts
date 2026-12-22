// NCC#470 — a home widget that renders nothing (the work rating, most of the
// day) must not keep a grid cell. There is no DOM in these tests, so this pins
// the rule in the source: the card's box hides when its inner box is empty,
// except while arranging, when it holds the controls.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dashboard = readFileSync(join(__dirname, '..', 'screens', 'Dashboard.tsx'), 'utf8');

describe('home grid', () => {
  it('hides the cell of a widget that renders nothing', () => {
    expect(dashboard).toContain("'has-[>div:empty]:hidden'");
  });
});
