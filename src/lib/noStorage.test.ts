import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// The app build gives supabase-js a stub instead of Storage (vite.config.ts), so
// `supabase.storage` throws there, and only there: other tests would not notice.
const SRC = join(__dirname, '..');
const sources = (readdirSync(SRC, { recursive: true }) as string[]).filter(
  (f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith('noStorage.ts'),
);

describe('supabase.storage', () => {
  it('is not used anywhere: Storage loads on demand', () => {
    expect(sources.length).toBeGreaterThan(100);
    expect(sources.filter((f) => /\bsupabase\s*\.storage\b/.test(readFileSync(join(SRC, f), 'utf8')))).toEqual([]);
  });
});
