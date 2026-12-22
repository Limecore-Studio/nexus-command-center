// Saving a new goal with something missing says what is missing, at its field;
// and the empty Goals screen says what a roadmap is.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { find, installMiniDom, press, props, render } from '../test/miniDom';

vi.mock('../lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: () => ({}) } } }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }));
vi.mock('../components/AppHeader', () => ({ default: ({ action }: { action: unknown }) => action }));

beforeAll(installMiniDom);

describe('Goals', () => {
  it('explains roadmaps when empty, and names what a new goal is missing', async () => {
    const { default: Goals } = await import('./Goals');
    const { box, unmount } = await render(createElement(Goals));
    expect(box.textContent).toContain('roadmaps.empty');
    expect(box.textContent).toContain('roadmaps.emptyBody');

    await press(find(box, (e) => e.tagName === 'BUTTON' && e.textContent === '+ goals.new'), 'onClick');
    await press(find(box, (e) => e.tagName === 'BUTTON' && e.textContent === 'common.add'), 'onClick');
    const title = find(box, (e) => e.attributes['data-field'] === 'title');
    expect(box.textContent).toContain('frm.enterTitle');
    expect(title.attributes['aria-invalid']).toBe('true');
    expect(title.focused).toBe(true);

    await press(title, 'onChange', 'Read more');
    expect(box.textContent).not.toContain('frm.enterTitle');
    expect(props(title).value).toBe('Read more');
    await unmount();
  });
});
