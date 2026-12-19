import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });
const { allocationBase } = await import('./portfolioCash');

// v2 (NCC#211): weights and allocation percentages against what is held.
describe('allocationBase', () => {
  it('adds positive cash', () => {
    expect(allocationBase(1000, 250)).toBe(1250);
  });
  it('ignores negative cash, so one holding is 100% and never 577%', () => {
    const base = allocationBase(967.75, -800);
    expect(base).toBe(967.75);
    expect((967.75 / base) * 100).toBe(100);
  });
  it('is zero with nothing held and nothing owed', () => {
    expect(allocationBase(0, -50)).toBe(0);
  });
});
