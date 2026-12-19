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
