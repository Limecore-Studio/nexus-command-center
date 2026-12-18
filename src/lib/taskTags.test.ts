import { describe, it, expect } from 'vitest';
import { parseTags, formatTags, hasTag, MAX_TAGS, MAX_TAG_LENGTH } from './taskTags';

describe('task tags (NCC#130)', () => {
  it('splits on commas, trims, drops # and blanks, keeps case as typed', () => {
    expect(parseTags(' Thesis, #errands ,, ;  Gym ')).toEqual(['Thesis', 'errands', 'Gym']);
  });
  it('drops repeats ignoring case, keeping the first spelling', () => {
    expect(parseTags('Thesis, thesis, THESIS')).toEqual(['Thesis']);
  });
  it('caps the count and the length', () => {
    expect(parseTags(Array.from({ length: 20 }, (_, i) => `t${i}`).join(','))).toHaveLength(MAX_TAGS);
    expect(parseTags('x'.repeat(100))[0]).toHaveLength(MAX_TAG_LENGTH);
  });
  it('is the inverse of formatTags for clean input, and tolerates no tags', () => {
    expect(parseTags(formatTags(['a', 'b c']))).toEqual(['a', 'b c']);
    expect(formatTags(undefined)).toBe('');
    expect(parseTags('')).toEqual([]);
  });
  it('finds a tag ignoring case', () => {
    expect(hasTag(['Thesis'], 'thesis')).toBe(true);
    expect(hasTag(null, 'x')).toBe(false);
  });
});
