import { beforeEach, describe, expect, it } from 'vitest';
import { HEIGHT_ROWS, clampSpan, columnsFor, defaultLayout, heightOf, loadLayout, parseLayout, resetLayout, saveLayout, WIDGET_IDS } from './homeLayout';
import { HEIGHTS_FOR, addItem, hiddenWidgets, moveItem, nextHeight, nextSpan, removeItem, setHeight, setSpan } from './homeLayoutEdit';

describe('home layout (NCC#449)', () => {
  beforeEach(() => localStorage.clear());

  it('every widget is on a default layout once', () => {
    for (const tier of ['phone', 'tablet', 'desktop'] as const) {
      expect(defaultLayout(tier).map((i) => i.id).sort()).toEqual([...WIDGET_IDS].sort());
    }
  });

  it('columns and sizes follow the screen size', () => {
    expect([columnsFor('phone'), columnsFor('tablet'), columnsFor('desktop')]).toEqual([2, 2, 3]);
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
    l = addItem(l, 'braindump', 'desktop');
    expect(l[l.length - 1]).toEqual({ id: 'braindump', span: 1 });
    expect(addItem(l, 'braindump', 'desktop')).toBe(l);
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

  // NCC#462: widths on a phone, and heights on every size.
  it('the phone has two columns: half or full width, full by default', () => {
    expect(clampSpan(3, 'phone')).toBe(2);
    expect(nextSpan(1, 'phone')).toBe(2);
    expect(nextSpan(2, 'phone')).toBe(1);
    expect(defaultLayout('phone').every((i) => i.span === 2)).toBe(true);
    expect(defaultLayout('tablet')[1].span).toBe(1);
  });

  it('a layout saved before heights existed loads unchanged, and a missing height is medium', () => {
    saveLayout('desktop', [{ id: 'tasks', span: 2 }]);
    const l = loadLayout('desktop');
    expect(l).toEqual([{ id: 'tasks', span: 2 }]);
    expect(heightOf(l[0])).toBe('m');
    expect(parseLayout([{ id: 'tasks', span: 1, height: 'xl' }], 'desktop')).toEqual([{ id: 'tasks', span: 1 }]);
    expect(parseLayout([{ id: 'tasks', span: 1, height: 'l' }], 'desktop')).toEqual([{ id: 'tasks', span: 1, height: 'l' }]);
  });

  it('a layout saved for the old one-column phone keeps looking the same: every card full width', () => {
    localStorage.setItem('nexus.home.layout.phone', JSON.stringify([{ id: 'tasks', span: 1 }, { id: 'today', span: 1 }]));
    expect(loadLayout('phone')).toEqual([{ id: 'tasks', span: 2 }, { id: 'today', span: 2 }]);
    // Once saved under the phone's new key, that is what loads (halved cards stay halved).
    saveLayout('phone', [{ id: 'tasks', span: 1 }]);
    expect(loadLayout('phone')).toEqual([{ id: 'tasks', span: 1 }]);
  });

  it('heights cycle through what a widget offers, and are set per widget', () => {
    expect([HEIGHT_ROWS.s, HEIGHT_ROWS.m, HEIGHT_ROWS.l]).toEqual([3, 5, 8]);
    expect(nextHeight('tasks', 's')).toBe('m');
    expect(nextHeight('tasks', 'l')).toBe('s');
    expect(nextHeight('overview', 'm')).toBe('s'); // the overview has two sizes
    expect(HEIGHTS_FOR.work).toEqual([]); // a single item: no height to choose
    expect(Object.keys(HEIGHTS_FOR).sort()).toEqual([...WIDGET_IDS].sort());
    const l = setHeight(defaultLayout('desktop'), 'tasks', 'l');
    expect(l.find((i) => i.id === 'tasks')).toMatchObject({ height: 'l' });
    expect(l.find((i) => i.id === 'goals')!.height).toBeUndefined();
  });

  it('Reset on the phone holds after a reload, also with a pre-#462 layout around (NCC#467)', () => {
    localStorage.setItem('nexus.home.layout.phone', JSON.stringify([{ id: 'tasks', span: 1 }, { id: 'goals', span: 1 }]));
    expect(loadLayout('phone').map((i) => i.id)).toEqual(['tasks', 'goals']);
    resetLayout('phone');
    expect(loadLayout('phone')).toEqual(defaultLayout('phone'));
  });

  it('a widget added after the layout was saved shows up; a removed one stays removed (NCC#468)', () => {
    saveLayout('desktop', [{ id: 'tasks', span: 2 }]);
    expect(loadLayout('desktop')).toEqual([{ id: 'tasks', span: 2 }]);
    // Saved by a version that did not have the Review widget yet.
    const known = WIDGET_IDS.filter((id) => id !== 'review');
    localStorage.setItem('nexus.home.layout.desktop', JSON.stringify({ items: [{ id: 'tasks', span: 2 }], known }));
    expect(loadLayout('desktop')).toEqual([{ id: 'tasks', span: 2 }, { id: 'review', span: 1 }]);
    localStorage.setItem('nexus.home.layout.phone2', JSON.stringify({ items: [], known }));
    expect(loadLayout('phone')).toEqual([{ id: 'review', span: 2 }]);
  });

  it('a widget added back on the phone is full width again (NCC#469)', () => {
    const without = removeItem(defaultLayout('phone'), 'tasks');
    expect(addItem(without, 'tasks', 'phone').slice(-1)[0]).toEqual({ id: 'tasks', span: 2 });
    expect(addItem(removeItem(defaultLayout('tablet'), 'today'), 'today', 'tablet').slice(-1)[0]).toEqual({ id: 'today', span: 2 });
  });
});
