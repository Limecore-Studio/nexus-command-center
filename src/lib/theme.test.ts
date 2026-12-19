import { beforeEach, describe, expect, it } from 'vitest';
import { dropLegacyEntitlementCache, preferredTheme, activeTheme } from './theme';

// v2 (NCC#452): every theme is free. No entitlement, nothing locked.
describe('themes are free for everyone', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('a device with no entitlement can choose Rack', () => {
    localStorage.setItem('nexus.theme', 'rack');
    expect(preferredTheme()).toBe('rack');
    expect(activeTheme()).toBe('rack');
  });

  it('a device that had Rack chosen keeps it after updating', () => {
    localStorage.setItem('nexus.theme', 'rack');
    localStorage.setItem('nexus.entitlement', JSON.stringify({ userId: 'u', expiresAt: '2020-01-01' }));
    dropLegacyEntitlementCache();
    expect(localStorage.getItem('nexus.entitlement')).toBeNull();
    expect(activeTheme()).toBe('rack');
  });

  it('an unknown stored value falls back to the default theme', () => {
    localStorage.setItem('nexus.theme', 'nope');
    expect(activeTheme()).toBe('instrument');
  });
});
