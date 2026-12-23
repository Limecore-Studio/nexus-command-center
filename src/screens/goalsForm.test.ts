// NCC#526 (NCC-1): the goal and roadmap forms. They open over the list, Add
// always works and says what is missing at its field, and the type picker is a
// radio group.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { find, installMiniDom, press, props, render, type El } from '../test/miniDom';

vi.mock('../lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: () => ({}) } } }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }));
vi.mock('../components/AppHeader', () => ({ default: ({ action }: { action: unknown }) => action }));

beforeAll(() => {
  installMiniDom();
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => { fn(); return 0; });
  Object.assign(document, { documentElement: {} });
  // The New menu places itself against its button.
  Object.assign((document.body as unknown as object).constructor.prototype, {
    getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
  });
});

/** The sheets are portals: they render into the page's body, not the screen's box. */
const body = () => document.body as unknown as El;
const button = (root: El, text: string) => find(root, (e) => e.tagName === 'BUTTON' && e.textContent === text);
const field = (label: string) => {
  const id = find(body(), (e) => e.tagName === 'LABEL' && e.textContent === label).attributes.for;
  return find(body(), (e) => e.attributes.id === id);
};

/** New, then what kind (NCC-5). */
async function addNew(box: El, kind: 'goals.new' | 'roadmaps.field') {
  await press(button(box, '+ tasks.new'), 'onClick');
  await press(button(body(), kind), 'onClick');
}

async function mount() {
  const { default: Goals } = await import('./Goals');
  const { ConfirmProvider } = await import('../components/ConfirmDialog');
  return render(createElement(ConfirmProvider, null, createElement(Goals)));
}

describe('Goals', () => {
  it('opens the goal form over the list and names what a new goal is missing', async () => {
    const { useGoalsStore } = await import('../store/useGoalsStore');
    const addGoal = vi.fn(async () => {});
    useGoalsStore.setState({ addGoal });
    const { box, unmount } = await mount();
    expect(box.textContent).toContain('roadmaps.empty');

    await addNew(box, 'goals.new');
    expect(box.textContent).toContain('roadmaps.empty');
    const form = find(body(), (e) => e.tagName === 'FORM');
    await press(form, 'onSubmit');
    const title = field('goalForm.title');
    expect(body().textContent).toContain('frm.enterTitle');
    expect(title.attributes['aria-invalid']).toBe('true');
    expect(addGoal).not.toHaveBeenCalled();

    await press(title, 'onChange', 'Read more');
    expect(body().textContent).not.toContain('frm.enterTitle');
    await press(form, 'onSubmit');
    expect(addGoal).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Read more', goalType: 'workout_count', targetDate: undefined,
    }));
    const { useUndoStore } = await import('../store/useUndoStore');
    expect(useUndoStore.getState().notice).toBe('goalForm.added');
    await unmount();
  });

  it('offers the types as one radio group that the arrow keys move', async () => {
    const { box, unmount } = await mount();
    await addNew(box, 'goals.new');
    const radios = () => body().all().filter((e) => e.attributes.role === 'radio' && e.attributes.class === 'type-opt');
    expect(radios()).toHaveLength(7);
    expect(radios().filter((r) => r.attributes['aria-checked'] === 'true')).toHaveLength(1);
    expect(radios().filter((r) => r.attributes.tabindex === '0')).toHaveLength(1);

    const checked = () => radios().findIndex((r) => r.attributes['aria-checked'] === 'true');
    const before = checked();
    const { act } = await import('react');
    await act(async () => props(radios()[before]).onKeyDown({ key: 'ArrowRight', preventDefault() {}, currentTarget: {} }));
    expect(checked()).toBe((before + 1) % 7);
    await unmount();
  });

  it('asks for a roadmap name at its field', async () => {
    const { box, unmount } = await mount();
    await addNew(box, 'roadmaps.field');
    await press(find(body(), (e) => e.tagName === 'FORM'), 'onSubmit');
    expect(body().textContent).toContain('goalForm.errRoadmapName');
    expect(field('roadmaps.name').attributes['aria-invalid']).toBe('true');
    await unmount();
  });
});
