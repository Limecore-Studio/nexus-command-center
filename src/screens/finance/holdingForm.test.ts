// NCC#526 (NCC-3): every field of Add holding has a name, and Add never does
// nothing: what is missing is said at its field.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { find, installMiniDom, press, render, type El } from '../../test/miniDom';

vi.mock('../../lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: () => ({}) } } }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));

beforeAll(() => {
  installMiniDom();
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => { fn(); return 0; });
  Object.assign(document, { documentElement: {} });
});

const body = () => document.body as unknown as El;
const labels = () => body().all().filter((e) => e.tagName === 'LABEL').map((e) => e.textContent);

async function mount() {
  const { default: HoldingForm } = await import('./HoldingForm');
  const { ConfirmProvider } = await import('../../components/ConfirmDialog');
  return render(createElement(ConfirmProvider, null, createElement(HoldingForm, { initial: null, onClose: () => {} })));
}

describe('Add holding', () => {
  it('names every field and says which one is missing', async () => {
    const { useFinanceStore } = await import('../../store/useFinanceStore');
    const addHolding = vi.fn(async () => 'h');
    useFinanceStore.setState({ addHolding });
    const { unmount } = await mount();
    expect(labels()).toEqual([
      'holdingForm.ticker', 'fin.mh.displayName', 'holdingForm.sector',
      'fin.mh.quantity', 'fin.mh.pricePerUnit', 'frm.currency', 'frm.date',
    ]);
    await press(find(body(), (e) => e.tagName === 'FORM'), 'onSubmit');
    for (const key of ['holdingForm.errName', 'holdingForm.errQty', 'holdingForm.errPrice']) {
      expect(body().textContent).toContain(key);
    }
    expect(addHolding).not.toHaveBeenCalled();
    await unmount();
  });
});
