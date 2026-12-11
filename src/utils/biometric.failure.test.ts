import { describe, expect, it } from 'vitest';
import i18n from '../i18n';
import { bioFailureReason } from './biometric';

// NCC#422: the lock screen showed "The system canceled authentication" on
// open, because the prompt had been cancelled by the system while the app was
// behind another one. A system cancel is silent; the user's own cancel, a
// failed match and a lockout still say what happened, in the app's language.
describe('bioFailureReason', () => {
  it('says nothing when the system or the app cancelled the prompt', () => {
    for (const code of ['systemCancel', 'appCancel', 'notInteractive', 'invalidContext']) {
      expect(bioFailureReason(code)).toBeUndefined();
    }
  });

  it('says what happened for a user cancel, a failed match and a lockout', () => {
    expect(bioFailureReason('userCancel')).toBe(i18n.t('lock.bioCancelled'));
    expect(bioFailureReason('authenticationFailed')).toBe(i18n.t('lock.bioFailed'));
    expect(bioFailureReason('biometryLockout')).toBe(i18n.t('lock.bioLockout'));
    expect(bioFailureReason('biometryNotEnrolled')).toBe(i18n.t('lock.bioUnavailable'));
  });

  it('never passes the plugin text through: unknown codes get our own message', () => {
    expect(bioFailureReason(undefined)).toBe(i18n.t('lock.bioFailed'));
    expect(bioFailureReason('somethingNew')).toBe(i18n.t('lock.bioFailed'));
    expect(i18n.t('lock.bioFailed')).not.toBe('lock.bioFailed');
  });
});
