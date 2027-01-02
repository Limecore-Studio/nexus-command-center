// NCC#595: the Android build keeps only the languages named in build.gradle. A
// language added to the app and not there would lose its widget texts.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SUPPORTED_LANGS } from './index';

describe('Android languages', () => {
  it('the package keeps every language of the app', () => {
    const gradle = readFileSync(join(__dirname, '../../android/app/build.gradle'), 'utf8');
    const kept = [...(/localeFilters \+= \[([^\]]+)\]/.exec(gradle)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    const wanted = SUPPORTED_LANGS.map((l) => (l === 'id' ? 'in' : l));
    expect(kept.sort()).toEqual([...wanted].sort());
  });
});
