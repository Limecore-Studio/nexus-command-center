import { describe, expect, it } from 'vitest';
import { usesGoogleSignIn, usesPasswordSignIn } from './authProviders';

const u = (app_metadata: Record<string, unknown>, is_anonymous = false) => ({ app_metadata, is_anonymous }) as never;

describe('sign-in providers (NCC#421)', () => {
  it('a Google account has no password to reset', () => {
    const g = u({ provider: 'google', providers: ['google'] });
    expect(usesPasswordSignIn(g)).toBe(false);
    expect(usesGoogleSignIn(g)).toBe(true);
  });
  it('an email/password account does', () => {
    expect(usesPasswordSignIn(u({ provider: 'email', providers: ['email'] }))).toBe(true);
  });
  it('an account with both linked can reset its password', () => {
    expect(usesPasswordSignIn(u({ provider: 'google', providers: ['google', 'email'] }))).toBe(true);
  });
  it('falls back to the single provider field on older sessions', () => {
    expect(usesPasswordSignIn(u({ provider: 'email' }))).toBe(true);
    expect(usesPasswordSignIn(u({ provider: 'google' }))).toBe(false);
  });
  it('anonymous and provider-less accounts get neither', () => {
    expect(usesPasswordSignIn(u({ provider: 'email', providers: ['email'] }, true))).toBe(false);
    expect(usesPasswordSignIn(u({}))).toBe(false);
    expect(usesGoogleSignIn(u({}))).toBe(false);
  });
});
