// Settings > Send password reset email: the code from the email can be typed
// there, and a right one opens the new-password screen.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { find, installMiniDom, press, props, render } from '../../test/miniDom';

const calls = vi.hoisted(() => ({ sent: [] as unknown[], verified: [] as unknown[], captchaFails: false }));
vi.mock('../../lib/captcha', () => ({
  withCaptcha: (run: (t?: string) => unknown) => (calls.captchaFails ? Promise.reject('challenge-closed') : run()),
}));
vi.mock('../../lib/supabase', () => ({
  OAUTH_REDIRECT_URL: 'x://cb',
  supabase: {
    auth: {
      onAuthStateChange: () => ({}),
      resetPasswordForEmail: async (email: string, opts: { redirectTo?: string }) => (calls.sent.push([email, opts.redirectTo]), { error: null }),
      verifyOtp: async (p: { token: string }) => (calls.verified.push(p), { error: p.token === '123456' ? null : { code: 'otp_expired' } }),
    },
  },
}));
const user = { id: 'u', email: 'a@example.com', app_metadata: { provider: 'email', providers: ['email'] }, identities: [{ provider: 'email' }] };
vi.mock('../../store/useSessionStore', () => ({
  useSessionStore: (pick: (s: unknown) => unknown) => pick({ user, signOut: async () => {} }),
  userDisplayName: () => 'A',
}));
vi.mock('../../store/useAuthStore', () => ({
  useAuthStore: (pick: (s: unknown) => unknown) => pick({ autoLockMinutes: 5 }),
  whenLocked: () => () => {},
}));
vi.mock('../../lib/isDesktop', () => ({ APP_LOCK_APPLIES: false }));
vi.mock('../../db/database', () => ({ clearAllLocalData: async () => {} }));
vi.mock('../../db/syncQueue', () => ({ listPending: async () => [] }));
vi.mock('../../utils/biometric', () => ({ biometricCapability: async () => ({ available: false, reason: '' }) }));
vi.mock('../../components/ChangeEmail', () => ({ default: () => null }));
vi.mock('./status', () => ({ leaveGuestMode: async () => {} }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));

beforeAll(installMiniDom);

async function open() {
  const { default: AccountPage } = await import('./AccountPage');
  const view = await render(createElement(AccountPage));
  const send = () => press(find(view.box, (e) => e.tagName === 'BUTTON' && e.textContent.includes('settings.sendPwReset')), 'onClick');
  return { ...view, send };
}

describe('password reset from Settings', () => {
  it('takes the code and starts the new-password step only when it is right', async () => {
    const recovery = await import('../../lib/passwordRecovery');
    const { box, send, unmount } = await open();
    await send();
    expect(calls.sent).toEqual([['a@example.com', 'x://cb']]);
    const form = () => find(box, (e) => e.tagName === 'FORM');
    const input = () => find(box, (e) => e.tagName === 'INPUT' && props(e).autoComplete === 'one-time-code');

    await press(input(), 'onChange', '999999');
    await press(form(), 'onSubmit');
    expect(box.textContent).toContain('auth.errOtp');
    expect(recovery.isRecoveryPending()).toBe(false);

    await press(input(), 'onChange', '123456');
    await press(form(), 'onSubmit');
    expect(calls.verified[calls.verified.length - 1]).toEqual({ email: 'a@example.com', token: '123456', type: 'recovery' });
    expect(recovery.isRecoveryPending()).toBe(true);
    recovery.endRecovery();
    await unmount();
  });

  it('says so when the captcha fails', async () => {
    calls.captchaFails = true;
    const { box, send, unmount } = await open();
    await send();
    expect(box.textContent).toContain('si.errReset');
    await unmount();
  });
});
