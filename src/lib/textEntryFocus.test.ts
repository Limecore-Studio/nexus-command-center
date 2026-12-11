import { describe, expect, it } from 'vitest';
import { raisesKeyboard } from './textEntryFocus';
import { quickLogTabFor } from './quickLogTab';

// No DOM in this test environment: element stand-ins with the fields
// raisesKeyboard reads.
const el = (tagName: string, attrs: { type?: string; readOnly?: boolean; disabled?: boolean } = {}) =>
  ({
    tagName,
    readOnly: !!attrs.readOnly,
    disabled: !!attrs.disabled,
    isContentEditable: false,
    getAttribute: (n: string) => (n === 'type' ? attrs.type ?? null : null),
  }) as unknown as EventTarget;

// NCC#424: the shell hides the tab bar and the FAB while one of these has focus.
describe('raisesKeyboard', () => {
  it('is true for fields that bring up the keyboard', () => {
    const yes = [el('INPUT'), el('INPUT', { type: 'text' }), el('INPUT', { type: 'number' }), el('INPUT', { type: 'email' }), el('TEXTAREA')];
    for (const e of yes) expect(raisesKeyboard(e)).toBe(true);
    expect(raisesKeyboard({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
  });
  it('is false for pickers, buttons, read-only and disabled fields', () => {
    const no = [el('INPUT', { type: 'date' }), el('INPUT', { type: 'checkbox' }), el('SELECT'), el('BUTTON'),
      el('INPUT', { readOnly: true }), el('INPUT', { disabled: true }), el('TEXTAREA', { readOnly: true }), el('BODY')];
    for (const e of no) expect(raisesKeyboard(e)).toBe(false);
    expect(raisesKeyboard(null)).toBe(false);
  });
});

describe('quickLogTabFor', () => {
  it('opens on Task from Tasks and on Expense elsewhere', () => {
    expect(quickLogTabFor('/tasks')).toBe('task');
    expect(quickLogTabFor('/finance')).toBe('expense');
    expect(quickLogTabFor('/')).toBe('expense');
  });
});
