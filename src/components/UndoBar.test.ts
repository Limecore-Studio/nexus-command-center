import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { installMiniDom, render, settle } from '../test/miniDom';

// NCC#526 (NCC-4) — the bar names what was deleted, cuts only the name, and
// Undo is one press.
installMiniDom();
const i18n = (await import('../i18n')).default;
const { deleteWithUndo, useUndoStore } = await import('../store/useUndoStore');
const { default: UndoBar } = await import('./UndoBar');

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

describe('UndoBar', () => {
  it('keeps the name in a span of its own inside the sentence', async () => {
    const { box } = await render(createElement(UndoBar));
    const commit = vi.fn();
    deleteWithUndo('x', 'A very long task name', commit);
    await settle();
    const all = box.all();
    const name = all.find((e) => e.attributes.class === 'undo-bar-name');
    expect(name?.textContent).toBe('A very long task name');
    expect(box.textContent).toBe('“A very long task name” deletedUndo');
    expect(all.find((e) => e.attributes.role === 'status')?.attributes['aria-live']).toBe('polite');
    useUndoStore.setState({ pending: null, hidden: new Set() });
  });
});
