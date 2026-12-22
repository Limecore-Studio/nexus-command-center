// NCC#525 — the biometric row must not show the plugin's English reason.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('Settings > Account, fingerprint row', () => {
  it('shows our own translated text when it cannot be used', () => {
    const src = readFileSync(join(__dirname, '..', 'screens', 'settings', 'AccountPage.tsx'), 'utf8');
    expect(src).toContain("bioAvailable ? t('settings.biometricSub') : t('settings.biometricUnavail')");
    expect(src).not.toContain('.reason');
  });
});
