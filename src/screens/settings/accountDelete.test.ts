// NCC#526 (NCC-12): signed in, "Delete my account" is one page and then one
// question; nothing is deleted until the question is answered with Delete.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { El, find, installMiniDom, press, render } from '../../test/miniDom';

const answer = { sure: false };
const confirm = vi.fn(async () => answer.sure);
const deleteAccount = vi.fn(async () => ({ deleted: 'nothing' as const }));

vi.mock('../../lib/supabase', () => ({ supabase: {}, readStoredSession: async () => null }));
vi.mock('../../lib/dataRights', () => ({ deleteAccount, downloadExport: vi.fn() }));
vi.mock('../../store/useSessionStore', () => ({
  useSessionStore: (pick: (s: unknown) => unknown) => pick({ user: { id: 'u1', email: 'a@b.test' } }),
}));
vi.mock('../../store/useAuthStore', () => ({
  useAuthStore: (pick: (s: unknown) => unknown) => pick({ hasPin: false }),
  whenLocked: () => () => {},
}));
vi.mock('../../components/ConfirmDialog', () => ({ useConfirm: () => confirm }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));

beforeAll(installMiniDom);

const body = () => document.body as unknown as El;
const button = (root: El, text: string) => find(root, (e) => e.tagName === 'BUTTON' && e.textContent.includes(text));

describe('delete account, signed in', () => {
  it('asks once, and deletes only on Delete', async () => {
    const { default: YourDataSection } = await import('./YourDataSection');
    const { box, unmount } = await render(createElement(YourDataSection));
    await press(button(box, 'settings.deleteAccount'), 'onClick');
    expect(body().textContent).toContain('setx.deleteWhat');
    expect(body().textContent).toContain('setx.exportFirst');
    expect(confirm).not.toHaveBeenCalled();

    const inSheet = () => button(find(body(), (e) => e.attributes.role === 'dialog'), 'settings.deleteAccount');
    await press(inSheet(), 'onClick');
    expect(confirm).toHaveBeenCalledWith({ title: 'setx.deleteTitle', message: 'setx.deleteBody', confirmLabel: 'common.delete' });
    expect(deleteAccount).not.toHaveBeenCalled();

    answer.sure = true;
    await press(inSheet(), 'onClick');
    expect(deleteAccount).toHaveBeenCalledOnce();
    await unmount();
  });
});
