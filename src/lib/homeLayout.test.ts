import { beforeEach, describe, expect, it } from 'vitest';
import { clampSpan, columnsFor, defaultLayout, loadLayout, parseLayout, resetLayout, saveLayout, WIDGET_IDS } from './homeLayout';
import { addItem, hiddenWidgets, moveItem, nextSpan, removeItem, setSpan } from './homeLayoutEdit';

describe('home layout (NCC#449)', () => {
  beforeEach(() => localStorage.clear());

  it('every widget is on a default layout once', () => {
    for (const tier of ['phone', 'tablet', 'desktop'] as const) {
      expect(defaultLayout(tier).map((i) => i.id).sort()).toEqual([...WIDGET_IDS].sort());
    }
  });

  it('columns and sizes follow the screen size', () => {
    expect([columnsFor('phone'), columnsFor('tablet'), columnsFor('desktop')]).toEqual([1, 2, 3]);
    expect(clampSpan(3, 'tablet')).toBe(2);
    expect(clampSpan(0, 'desktop')).toBe(1);
    expect(clampSpan(NaN, 'desktop')).toBe(1);
    expect(nextSpan(1, 'desktop')).toBe(2);
    expect(nextSpan(3, 'desktop')).toBe(1);
    expect(nextSpan(2, 'tablet')).toBe(1);
  });

  it('moves, resizes, removes and adds', () => {
    let l = defaultLayout('desktop');
    l = moveItem(l, 'review', -1);
    expect(l.map((i) => i.id).slice(-2)).toEqual(['review', 'goals']);
    expect(moveItem(l, 'today', -5)).toBe(l); // already first
    l = setSpan(l, 'today', 3, 'desktop');
    expect(l[0].span).toBe(3);
    l = removeItem(l, 'braindump');
    expect(hiddenWidgets(l)).toEqual(['braindump']);
    l = addItem(l, 'braindump');
    expect(l[l.length - 1]).toEqual({ id: 'braindump', span: 1 });
    expect(addItem(l, 'braindump')).toBe(l);
  });

  it('a stored layout is cleaned: unknown ids, repeats and oversize spans', () => {
    const p = parseLayout([{ id: 'today', span: 3 }, { id: 'nope', span: 1 }, { id: 'today', span: 1 }, { id: 'tasks', span: 9 }, 7], 'tablet');
    expect(p).toEqual([{ id: 'today', span: 2 }, { id: 'tasks', span: 2 }]);
    expect(parseLayout('x', 'phone')).toBeNull();
  });

  it('is kept per screen size and reset goes back to the default', () => {
    saveLayout('desktop', [{ id: 'tasks', span: 2 }]);
    expect(loadLayout('desktop')).toEqual([{ id: 'tasks', span: 2 }]);
    expect(loadLayout('phone')).toEqual(defaultLayout('phone'));
    expect(resetLayout('desktop')).toEqual(defaultLayout('desktop'));
    expect(loadLayout('desktop')).toEqual(defaultLayout('desktop'));
  });

  it('an empty saved layout stays empty (everything removed is a choice)', () => {
    saveLayout('phone', []);
    expect(loadLayout('phone')).toEqual([]);
  });

  it('corrupt storage falls back to the default', () => {
    localStorage.setItem('nexus.home.layout.phone', '{not json');
    expect(loadLayout('phone')).toEqual(defaultLayout('phone'));
  });
});
