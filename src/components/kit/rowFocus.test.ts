import { describe, it, expect } from 'vitest';
import { nextRowTarget } from './rowFocus';

// NCC#526 (NCC-4): where focus goes after a delete.
describe('nextRowTarget', () => {
  it('takes the next row, then the one before, then the Add button', () => {
    expect(nextRowTarget(['a', 'b', 'c'], 'b', 'add')).toBe('c');
    expect(nextRowTarget(['a', 'b'], 'b', 'add')).toBe('a');
    expect(nextRowTarget(['a'], 'a', 'add')).toBe('add');
    expect(nextRowTarget([], 'a', null)).toBeNull();
  });
});
