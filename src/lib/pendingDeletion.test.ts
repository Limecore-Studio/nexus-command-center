import { describe, it, expect, beforeEach, vi } from 'vitest';

// v1.23 (limecore#136): the pending_deletions read and the cancel. The table
// may not exist yet when this ships, so every failure must read as "nothing
// pending", and a cancel must prove the row is gone.

type Result = { data: unknown; error: null | { message: string } };
const h = vi.hoisted(() => ({
  selects: [] as Result[],
  deleteResult: { data: null, error: null } as Result,
  throwOnSelect: false,
  log: [] as string[],
}));

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const chain = {
        _op: '',
        select(cols: string) {
          chain._op = `select ${cols}`;
          return chain;
        },
        delete() {
          chain._op = 'delete';
          return chain;
        },
        eq(col: string, val: string) {
          h.log.push(`${table} ${chain._op} ${col}=${val}`);
          if (chain._op === 'delete') return Promise.resolve(h.deleteResult);
          return chain;
        },
        maybeSingle() {
          if (h.throwOnSelect) return Promise.reject(new Error('network'));
          return Promise.resolve(h.selects.shift() ?? { data: null, error: null });
        },
      };
      return chain;
    },
  },
}));

const { fetchPendingDeletion, cancelPendingDeletion, formatEraseDate } = await import('./pendingDeletion');

beforeEach(() => {
  Object.assign(h, { selects: [], deleteResult: { data: null, error: null }, throwOnSelect: false, log: [] });
});

describe('fetchPendingDeletion', () => {
  it('returns the erase time of the user’s own row', async () => {
    h.selects = [{ data: { erase_after: '2026-12-11T09:30:00Z' }, error: null }];
    expect(await fetchPendingDeletion('u1')).toEqual({ eraseAfter: '2026-12-11T09:30:00Z' });
    expect(h.log).toEqual(['pending_deletions select erase_after user_id=u1']);
  });

  it('no row: nothing pending', async () => {
    expect(await fetchPendingDeletion('u1')).toBeNull();
  });

  it('a missing table (or any error) reads as nothing pending', async () => {
    h.selects = [{ data: null, error: { message: 'relation "public.pending_deletions" does not exist' } }];
    expect(await fetchPendingDeletion('u1')).toBeNull();
  });

  it('a thrown network failure reads as nothing pending', async () => {
    h.throwOnSelect = true;
    expect(await fetchPendingDeletion('u1')).toBeNull();
  });

  it('a row without a usable time reads as nothing pending', async () => {
    h.selects = [{ data: { erase_after: null }, error: null }];
    expect(await fetchPendingDeletion('u1')).toBeNull();
  });
});

describe('cancelPendingDeletion', () => {
  it('deletes the user’s own row, then confirms it is gone', async () => {
    await expect(cancelPendingDeletion('u1')).resolves.toBeUndefined();
    expect(h.log).toEqual([
      'pending_deletions delete user_id=u1',
      'pending_deletions select user_id user_id=u1',
    ]);
  });

  it('a delete error throws', async () => {
    h.deleteResult = { data: null, error: { message: 'denied' } };
    await expect(cancelPendingDeletion('u1')).rejects.toThrow('denied');
  });

  it('a row still there after the delete (filtered by RLS) throws', async () => {
    h.selects = [{ data: { user_id: 'u1' }, error: null }];
    await expect(cancelPendingDeletion('u1')).rejects.toThrow('still scheduled');
  });
});

it('formatEraseDate gives a date in the given language', () => {
  expect(formatEraseDate('2026-12-11T09:30:00Z', 'en-GB')).toBe('11 December 2026');
});
