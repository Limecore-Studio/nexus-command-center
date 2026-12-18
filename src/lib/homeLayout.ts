// v2 (NCC#449) — a home you arrange. The cards on the home screen are widgets
// the user adds, removes, moves and resizes. The arrangement is kept on this
// device, one per screen size (phone, tablet, desktop): a layout that is right
// for three columns is wrong for one, so each size has its own.
//
// Pure functions plus a thin localStorage wrapper. Nothing here is synced: a
// layout is a device preference like the theme.

import type { ShellTier } from './useShell';

export const WIDGET_IDS = [
  'today',
  'habits',
  'work',
  'patterns',
  'overview',
  'finance',
  'tasks',
  'braindump',
  'goals',
  'review',
] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

/** How many columns of the grid a widget takes. */
export type Span = 1 | 2 | 3;

export interface LayoutItem {
  id: WidgetId;
  span: Span;
}

export const isWidgetId = (v: unknown): v is WidgetId => typeof v === 'string' && (WIDGET_IDS as readonly string[]).includes(v);

/** Columns of the home grid at a tier (the desktop grid was three columns
 *  already; tablet two; the phone one). */
export function columnsFor(tier: ShellTier): 1 | 2 | 3 {
  return tier === 'desktop' ? 3 : tier === 'tablet' ? 2 : 1;
}

export function clampSpan(span: number, tier: ShellTier): Span {
  const max = columnsFor(tier);
  const s = Math.round(span);
  return Math.max(1, Math.min(max, Number.isFinite(s) ? s : 1)) as Span;
}

/** What a device shows before the user changes anything. */
export function defaultLayout(tier: ShellTier): LayoutItem[] {
  const order: WidgetId[] = ['today', 'habits', 'work', 'patterns', 'overview', 'finance', 'tasks', 'braindump', 'goals', 'review'];
  return order.map((id) => ({ id, span: id === 'today' && tier === 'tablet' ? 2 : 1 }));
}

/** A stored value → a layout for `tier`, or null when it is unusable. Unknown
 *  ids and repeats are dropped (a widget appears once), spans are clamped. */
export function parseLayout(raw: unknown, tier: ShellTier): LayoutItem[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: LayoutItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const { id, span } = r as { id?: unknown; span?: unknown };
    if (!isWidgetId(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, span: clampSpan(Number(span), tier) });
  }
  return out;
}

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

const key = (tier: ShellTier) => `nexus.home.layout.${tier}`;

export function loadLayout(tier: ShellTier): LayoutItem[] {
  try {
    const raw = localStorage.getItem(key(tier));
    if (raw) {
      const parsed = parseLayout(JSON.parse(raw), tier);
      if (parsed) return parsed;
    }
  } catch {
    /* unreadable: the default */
  }
  return defaultLayout(tier);
}

export function saveLayout(tier: ShellTier, items: LayoutItem[]): void {
  try {
    localStorage.setItem(key(tier), JSON.stringify(items));
  } catch {
    /* storage unavailable: the arrangement just won't survive a relaunch */
  }
}

export function resetLayout(tier: ShellTier): LayoutItem[] {
  try {
    localStorage.removeItem(key(tier));
  } catch {
    /* nothing to remove */
  }
  return defaultLayout(tier);
}
