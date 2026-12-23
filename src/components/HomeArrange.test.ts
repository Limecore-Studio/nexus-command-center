// NCC#526 (NCC-6): each card has one bar, which opens a sheet with the moves,
// sizes and "Take off Home".
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { find, installMiniDom, press, render, type El } from '../test/miniDom';

vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (k: string, o?: { card?: string; n?: number; total?: number }) => (o?.n ? `${o.card}, ${o.n} of ${o.total}` : k),
    i18n: { language: 'en' },
  }),
}));

beforeAll(() => {
  installMiniDom();
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => { fn(); return 0; });
});

const body = () => document.body as unknown as El;

describe('WidgetControls', () => {
  it('opens a sheet, keeps it open after a move, and closes it when the card is taken off', async () => {
    const { WidgetControls } = await import('./HomeArrange');
    const onMove = vi.fn();
    const onRemove = vi.fn();
    const { box, unmount } = await render(
      createElement(WidgetControls, {
        id: 'work', span: 2, height: 'm', tier: 'phone', index: 0, total: 3,
        onMove, onWidth: vi.fn(), onHeight: vi.fn(), onRemove,
      }),
    );
    const bar = find(box, (e) => e.tagName === 'BUTTON');
    expect(bar.attributes['aria-label']).toBe('home.edit');
    await press(bar, 'onClick');

    const button = (text: string) => find(body(), (e) => e.tagName === 'BUTTON' && e.textContent === text);
    expect(button('home.moveUp').attributes['aria-disabled']).toBe('true');
    await press(button('home.moveUp'), 'onClick');
    expect(onMove).not.toHaveBeenCalled();
    await press(button('home.moveDown'), 'onClick');
    expect(onMove).toHaveBeenCalledWith(1);
    expect(body().textContent).toContain('home.widget.work, 1 of 3');
    // The work rating is one item: no height to choose.
    expect(body().textContent).not.toContain('home.height');

    await press(button('home.takeOff'), 'onClick');
    expect(onRemove).toHaveBeenCalledOnce();
    expect(body().textContent).not.toContain('home.takeOff');
    await unmount();
  });
});
