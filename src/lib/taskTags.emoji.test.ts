// NCC#482 — the length cap must not cut an emoji in half.
import { describe, it, expect } from 'vitest';
import { parseTags } from './taskTags';

describe('parseTags at the length limit', () => {
  it('keeps whole characters', () => {
    expect(parseTags('a'.repeat(23) + '\u{1F600}x')).toEqual(['a'.repeat(23) + '\u{1F600}']);
  });
});
