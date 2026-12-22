// A guest has no account: "Delete account" erases this device at once, so its
// dialog must not promise 7 days to cancel.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { El, find, installMiniDom, press, render } from '../../test/miniDom';

vi.mock('../../lib/supabase', () => ({ supabase: {}, readStoredSession: async () => null }));
vi.mock('../../store/useSessionStore', () => ({ useSessionStore: (pick: (s: unknown) => unknown) => pick({ user: null }) }));
vi.mock('../../store/useAuthStore', () => ({
  useAuthStore: (pick: (s: unknown) => unknown) => pick({ hasPin: false }),
  whenLocked: () => () => {},
}));
vi.mock('../../components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));

beforeAll(installMiniDom);

describe('delete account as a guest', () => {
  it('says the data is erased, not that there are 7 days to cancel', async () => {
    const { default: YourDataSection } = await import('./YourDataSection');
    const { box, unmount } = await render(createElement(YourDataSection));
    await press(find(box, (e) => e.tagName === 'BUTTON' && e.textContent.includes('settings.deleteAccount')), 'onClick');
    const dialog = (document.body as unknown as El).textContent;
    expect(dialog).toContain('settings.clearAllConfirm');
    expect(dialog).not.toContain('setx.delete');
    await unmount();
  });
});
