// NCC#525 — web: a failed reset link landed on the sign-in screen with no reason.
import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: { auth: { onAuthStateChange: () => ({}) } } }));

const replaced: string[] = [];
vi.stubGlobal('window', {
  location: { href: 'https://ncc.example/?code=abc#/auth/login' },
  history: { state: null, replaceState: (_s: unknown, _t: string, url: string) => replaced.push(url) },
});
const { isLinkProblem, hasLinkProblem, linkProblemShown } = await import('./linkProblem');

describe('a link that did not work', () => {
  it('is an expired one, or a code nothing redeemed', () => {
    const at = (rest: string) => isLinkProblem(`https://ncc.example/${rest}`);
    expect(at('?error=access_denied&error_code=otp_expired&error_description=x')).toBe(true);
    expect(at('#error=access_denied&error_code=otp_expired')).toBe(true);
    expect(at('?code=abc')).toBe(true);
    expect(at('?error=access_denied&error_code=bad_oauth_state')).toBe(false);
    expect(at('?error_description=Your+account+is+locked')).toBe(false);
    expect(at('#/finance')).toBe(false);
  });

  it('is said once, and leaves the address', () => {
    expect(hasLinkProblem()).toBe(true);
    linkProblemShown();
    linkProblemShown();
    expect(replaced).toEqual(['/#/auth/login']);
    expect(hasLinkProblem()).toBe(false);
  });
});
