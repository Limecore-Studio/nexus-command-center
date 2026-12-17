import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { exportTables, compare } from '../scripts/check-export-tables.mjs';

// limecore#133 — "Export my data" must read every table that holds the user's
// rows. scripts/check-export-tables.mjs and supabase/user-tables.json are
// vendored from StudyDesk (Limecore-Studio/StudyDesk#363), which generates the
// JSON from the migrations. When any repo adds a user table, it goes into
// StudyDesk's user-tables.baseline.json; copy the regenerated JSON here.

describe('check-export-tables (vendored from StudyDesk)', () => {
  const src = `
    const X = 1;
    export const SERVER_TABLES: readonly T[] = [
      // { table: 'commented_out' },
      { table: 'profiles', owner: 'id' },
      { table: 'subjects' },
      { table: "audit_log", owner: 'none' },
    ];
    const other = [{ table: 'not_in_list' }];`;

  it('reads the table names from the SERVER_TABLES literal only', () => {
    expect(exportTables(src)).toEqual(['profiles', 'subjects', 'audit_log']);
  });

  it('reports missing, excluded and duplicate tables', () => {
    const user = { tables: [
      { table: 'profiles' }, { table: 'subjects' }, { table: 'grades' },
      { table: 'rate_limits', excluded: 'deny-all' },
    ] };
    expect(compare(['profiles', 'subjects', 'subjects', 'rate_limits', 'audit_log'], user)).toEqual({
      missing: ['grades'], excluded: ['rate_limits'], duplicates: ['subjects'], extra: ['audit_log'],
    });
  });

  it("NCC's export covers every user table", () => {
    const listed = exportTables(readFileSync('src/lib/dataRights.ts', 'utf8'));
    const user = JSON.parse(readFileSync('supabase/user-tables.json', 'utf8'));
    const { missing, excluded, duplicates } = compare(listed, user);
    expect({ missing, excluded, duplicates }).toEqual({ missing: [], excluded: [], duplicates: [] });
  });
});
