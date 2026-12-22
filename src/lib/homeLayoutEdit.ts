// v2 (NCC#449): the edits the Arrange panel makes to the home layout. Split
// from homeLayout.ts, which a cold start needs to read the saved arrangement,
// so this loads only when someone arranges the home screen.
import { WIDGET_IDS, clampSpan, columnsFor, defaultSpan, type Height, type LayoutItem, type Span, type WidgetId } from './homeLayout';
import type { ShellTier } from './useShell';

/** Move a widget `delta` places earlier (negative) or later (positive). */
export function moveItem(items: LayoutItem[], id: WidgetId, delta: number): LayoutItem[] {
  const from = items.findIndex((i) => i.id === id);
  if (from < 0) return items;
  const to = Math.max(0, Math.min(items.length - 1, from + delta));
  if (to === from) return items;
  const next = items.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function setSpan(items: LayoutItem[], id: WidgetId, span: number, tier: ShellTier): LayoutItem[] {
  return items.map((i) => (i.id === id ? { ...i, span: clampSpan(span, tier) } : i));
}

export function removeItem(items: LayoutItem[], id: WidgetId): LayoutItem[] {
  return items.filter((i) => i.id !== id);
}

/** Add a widget at the end, at its default width (NCC#469). Already there: unchanged. */
export function addItem(items: LayoutItem[], id: WidgetId, tier: ShellTier): LayoutItem[] {
  return items.some((i) => i.id === id) ? items : [...items, { id, span: defaultSpan(id, tier) }];
}

/** The widgets that are not on the home screen, in catalogue order. */
export function hiddenWidgets(items: LayoutItem[]): WidgetId[] {
  const on = new Set(items.map((i) => i.id));
  return WIDGET_IDS.filter((id) => !on.has(id));
}

/** The next size when a widget's size button is pressed: 1 → 2 → … → max → 1. */
export function nextSpan(span: Span, tier: ShellTier): Span {
  const max = columnsFor(tier);
  return (span >= max ? 1 : span + 1) as Span;
}


/** The heights a widget offers (NCC#462). Most show 3 / 5 / 8 rows; the
 *  overview has two sizes (two tiles or four); the work rating and the
 *  patterns card are one item each, so a height would change nothing. */
export const HEIGHTS_FOR: Record<WidgetId, readonly Height[]> = {
  today: ['s', 'm', 'l'],
  habits: ['s', 'm', 'l'],
  work: [],
  patterns: [],
  overview: ['s', 'm'],
  finance: ['s', 'm', 'l'],
  tasks: ['s', 'm', 'l'],
  braindump: ['s', 'm', 'l'],
  goals: ['s', 'm', 'l'],
  review: ['s', 'm', 'l'],
};

/** The next height when a widget's height button is pressed: s → m → l → s. */
export function nextHeight(id: WidgetId, current: Height): Height {
  const options = HEIGHTS_FOR[id];
  return options[(options.indexOf(current) + 1) % options.length] ?? current;
}

export function setHeight(items: LayoutItem[], id: WidgetId, height: Height): LayoutItem[] {
  return items.map((i) => (i.id === id ? { ...i, height } : i));
}
