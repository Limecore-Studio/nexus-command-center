// NCC#483 — study time on Home is formatted in the app's language, as on the
// Weekly Review screen. No DOM in these tests, so this pins the source.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dashboard = readFileSync(join(__dirname, '..', 'screens', 'Dashboard.tsx'), 'utf8');

describe('home Review widget', () => {
  it('has no hardcoded hour unit', () => {
    expect(dashboard).toContain('value={formatMinutes(week.studies.studyMinutes)}');
  });
});
