// v2 (NCC#449): the edits the Arrange panel makes to the home layout. Split
// from homeLayout.ts, which a cold start needs to read the saved arrangement,
// so this loads only when someone arranges the home screen.
import { WIDGET_IDS, clampSpan, columnsFor, type LayoutItem, type Span, type WidgetId } from './homeLayout';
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

/** Add a widget at the end, one column wide. Already there: unchanged. */
export function addItem(items: LayoutItem[], id: WidgetId): LayoutItem[] {
  return items.some((i) => i.id === id) ? items : [...items, { id, span: 1 }];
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

