// NCC#473 — a JSON body of `null` (or any non-object) is a bad request, not a
// TypeError that answers 500 without CORS headers.
import { describe, it, expect } from 'vitest';
import { readJsonObject } from '../supabase/functions/ai-generate/body.ts';

const post = (text) => new Request('http://local/', { method: 'POST', body: text });

describe('ai-generate request body', () => {
  it('is an object or nothing', async () => {
    for (const bad of ['null', '[]', '1', '"x"', 'true', '{not json', '']) {
      expect(await readJsonObject(post(bad)), bad).toBeNull();
    }
    expect(await readJsonObject(post('{"prompt":"hi"}'))).toEqual({ prompt: 'hi' });
  });
});
