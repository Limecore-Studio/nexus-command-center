// NCC#466 — supabase/user-tables.json is vendored from StudyDesk, and the export
// coverage check can only guard the tables it lists. A stale copy (it lacked
// `roadmaps`) let an export lose a table with CI green.
import { describe, it, expect, vi } from 'vitest';
import tables from '../../supabase/user-tables.json';

vi.mock('./supabase', () => ({ supabase: {}, readStoredSession: async () => null }));
const { SERVER_TABLES } = await import('./dataRights');

describe('the vendored user table list', () => {
  it('has every table the export reads by user_id', () => {
    const listed = new Set(tables.tables.map((t) => t.table));
    const byUser = SERVER_TABLES.filter((t) => (t.owner ?? 'user_id') === 'user_id').map((t) => t.table);
    expect(byUser.filter((t) => !listed.has(t))).toEqual([]);
  });
});
