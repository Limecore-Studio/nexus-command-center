// A captcha that fails or is closed rejects. Sign-in, sign-up and reset must
// say something and give their buttons back, not stay busy until a restart.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { find, installMiniDom, press, props, render, type El } from '../../test/miniDom';

vi.mock('../../lib/captcha', () => ({ withCaptcha: () => Promise.reject('challenge-closed') }));
vi.mock('../../lib/supabase', () => ({
  supabase: { auth: { onAuthStateChange: () => ({}) } },
  OAUTH_REDIRECT_URL: 'x://cb',
  OAUTH_FAILED_EVENT: 'oauth-failed',
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {}, useLocation: () => ({ state: null }) }));

beforeAll(installMiniDom);

const type = (box: El, autoComplete: string, value: string) =>
  press(find(box, (e) => e.tagName === 'INPUT' && props(e).autoComplete === autoComplete), 'onChange', value);
const submitButton = (box: El) => find(box, (e) => props(e).type === 'submit');
const button = (box: El, text: string) => find(box, (e) => e.tagName === 'BUTTON' && e.textContent === text);
const form = (box: El) => find(box, (e) => e.tagName === 'FORM');

describe('a captcha that fails', () => {
  it('leaves sign-in and reset usable', async () => {
    localStorage.setItem('ncc.onboarded', '1'); // a returning user: "email" signs in
    const { default: Login } = await import('./Login');
    const { box, unmount } = await render(createElement(Login));
    await press(button(box, 'si.email'), 'onClick');
    await type(box, 'email', 'a@example.com');
    await type(box, 'current-password', 'pw');
    await press(form(box), 'onSubmit');
    expect(box.textContent).toContain('auth.errNetwork');
    expect(props(submitButton(box)).disabled).toBe(false);

    await press(button(box, 'si.forgot'), 'onClick');
    await press(form(box), 'onSubmit');
    expect(box.textContent).toContain('si.errReset');
    expect(props(submitButton(box)).disabled).toBe(false);
    await unmount();
  });

  it('leaves sign-up usable', async () => {
    const { default: Signup } = await import('./Signup');
    const { box, unmount } = await render(createElement(Signup));
    await type(box, 'name', 'A');
    await type(box, 'email', 'a@example.com');
    await type(box, 'new-password', 'Abcdefgh1234!');
    await press(form(box), 'onSubmit');
    expect(box.textContent).toContain('auth.errNetwork');
    expect(props(submitButton(box)).disabled).toBe(false);
    await unmount();
  });
});
