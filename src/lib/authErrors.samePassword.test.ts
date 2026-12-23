// NCC#525 — reusing the old password on "Set a new password" answered in English.
import { describe, it, expect, beforeAll } from 'vitest';
import i18n, { setLanguage } from '../i18n';
import '../i18n/passwordStrings';
import { translateAuthError } from './authErrors';

beforeAll(() => setLanguage('fi'));

describe('same_password', () => {
  it('is said in the chosen language', () => {
    const err = { code: 'same_password', message: 'New password should be different from the old password.' };
    expect(translateAuthError(err, i18n.t)).toBe('Tämä on nykyinen salasanasi. Valitse uusi.');
  });
});
