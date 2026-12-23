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

/** NCC#462: how much a widget shows. Small / medium / large; a layout saved
 *  before heights existed has none, and none reads as medium. */
export type Height = 's' | 'm' | 'l';
export const HEIGHTS: readonly Height[] = ['s', 'm', 'l'];

export interface LayoutItem {
  id: WidgetId;
  span: Span;
  height?: Height;
}

/** How many list rows a widget shows at each height (tasks 3 / 5 / 8). */
export const HEIGHT_ROWS: Record<Height, number> = { s: 3, m: 5, l: 8 };
export const heightOf = (item: Pick<LayoutItem, 'height'>): Height => item.height ?? 'm';

export const isWidgetId = (v: unknown): v is WidgetId => typeof v === 'string' && (WIDGET_IDS as readonly string[]).includes(v);

/** Columns of the home grid at a tier: two on a phone (NCC#462: a widget there
 *  is half or full width) and on a tablet, three on a desktop. */
export function columnsFor(tier: ShellTier): 2 | 3 {
  return tier === 'desktop' ? 3 : 2;
}

export function clampSpan(span: number, tier: ShellTier): Span {
  const max = columnsFor(tier);
  const s = Math.round(span);
  return Math.max(1, Math.min(max, Number.isFinite(s) ? s : 1)) as Span;
}

/** A widget's width before the user changes it: the phone's grid is two
 *  columns, so a card there is full width (what the single column showed). */
export const defaultSpan = (id: WidgetId, tier: ShellTier): Span =>
  tier === 'phone' || (id === 'today' && tier === 'tablet') ? 2 : 1;

/** What a device shows before the user changes anything. */
export function defaultLayout(tier: ShellTier): LayoutItem[] {
  const order: WidgetId[] = ['today', 'habits', 'work', 'patterns', 'overview', 'finance', 'tasks', 'braindump', 'goals', 'review'];
  return order.map((id) => ({ id, span: defaultSpan(id, tier) }));
}

/** A stored value → a layout for `tier`, or null when it is unusable. Unknown
 *  ids and repeats are dropped (a widget appears once), spans are clamped. */
export function parseLayout(raw: unknown, tier: ShellTier): LayoutItem[] | null {
  // Saved as { items, known }, `known` being every widget that existed then: one
  // added later is told apart from one the user removed (NCC#468). A bare array
  // (development builds before this) counts as knowing them all.
  const { items, known } = (Array.isArray(raw) ? { items: raw } : raw || {}) as { items?: unknown; known?: unknown };
  if (!Array.isArray(items)) return null;
  const seen = new Set<string>();
  const out: LayoutItem[] = [];
  for (const r of items) {
    if (!r || typeof r !== 'object') continue;
    const { id, span, height } = r as { id?: unknown; span?: unknown; height?: unknown };
    if (!isWidgetId(id) || seen.has(id)) continue;
    seen.add(id);
    // A missing or unknown height stays missing (read as medium), so an old
    // layout is saved back exactly as it was loaded.
    const h = (HEIGHTS as readonly unknown[]).includes(height) ? (height as Height) : undefined;
    out.push({ id, span: clampSpan(Number(span), tier), ...(h && { height: h }) });
  }
  if (Array.isArray(known)) {
    for (const id of WIDGET_IDS) if (!known.includes(id) && !seen.has(id)) out.push({ id, span: defaultSpan(id, tier) });
  }
  return out;
}

// The phone's key changed with its grid (NCC#462): layouts saved under the old
// one were laid out for a single column, where every card was full width.
const key = (tier: ShellTier) => `nexus.home.layout.${tier === 'phone' ? 'phone2' : tier}`;
const LEGACY_PHONE = 'nexus.home.layout.phone';

export function loadLayout(tier: ShellTier): LayoutItem[] {
  try {
    const raw = localStorage.getItem(key(tier));
    if (raw) {
      const parsed = parseLayout(JSON.parse(raw), tier);
      if (parsed) return parsed;
    } else if (tier === 'phone') {
      const old = localStorage.getItem(LEGACY_PHONE);
      const parsed = old ? parseLayout(JSON.parse(old), tier) : null;
      if (parsed) return parsed.map((i) => ({ ...i, span: 2 }));
    }
  } catch {
    /* unreadable: the default */
  }
  return defaultLayout(tier);
}

export function saveLayout(tier: ShellTier, items: LayoutItem[]): void {
  try {
    localStorage.setItem(key(tier), JSON.stringify({ items, known: WIDGET_IDS }));
  } catch {
    /* storage unavailable: the arrangement just won't survive a relaunch */
  }
}

export function resetLayout(tier: ShellTier): LayoutItem[] {
  try {
    localStorage.removeItem(key(tier));
    // Or the old arrangement would come back on the next load (NCC#467).
    if (tier === 'phone') localStorage.removeItem(LEGACY_PHONE);
  } catch {
    /* nothing to remove */
  }
  return defaultLayout(tier);
}
