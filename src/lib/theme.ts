// Theme selection — "instrument" (the v1.10 default) plus "rack". Both are free
// for everyone (v2, NCC#452): there is no entitlement and nothing is locked.
//
// The default theme is defined on bare `:root` and is never edited. Rack is an
// additive `[data-theme="rack"]` scope over the same custom-property names,
// so removing the attribute returns the app to v1.10 exactly. That is the
// regression gate the handoff asks for, and it is why `applyTheme('instrument')`
// removes the attribute rather than setting a third value.
//
// Applying is split in two: the pre-paint pass (public/theme-boot.js) sets the attribute
// from storage before the stylesheet paints (so a Rack user never sees a frame
// of the instrument theme), and this module owns every change after that.

import { useSyncExternalStore } from 'react';

export const FREE_THEME = 'instrument' as const;
export const EXTRA_THEMES = ['rack'] as const;
export type ThemeId = typeof FREE_THEME | (typeof EXTRA_THEMES)[number];
export const THEMES: ThemeId[] = [FREE_THEME, ...EXTRA_THEMES];

/** Shared with the pre-paint pass in public/theme-boot.js — two readers of one value. */
export const THEME_KEY = 'nexus.theme';

/** What the user last chose. An unknown or missing value is the default theme. */
export function preferredTheme(): ThemeId {
  try {
    const v = localStorage.getItem(THEME_KEY) as ThemeId | null;
    return v && THEMES.includes(v) ? v : FREE_THEME;
  } catch {
    return FREE_THEME;
  }
}

/** What should actually render: the saved choice, which is always allowed. */
export function activeTheme(): ThemeId {
  return preferredTheme();
}

/** v1.15 — fired on window after every apply. */
export const THEME_EVENT = 'nexus-theme-change';

export function applyTheme(theme: ThemeId = activeTheme()): ThemeId {
  const el = document.documentElement;
  if (theme === FREE_THEME || !THEMES.includes(theme)) delete el.dataset.theme;
  else el.dataset.theme = theme;
  window.dispatchEvent(new Event(THEME_EVENT));
  return theme;
}

function renderedTheme(): ThemeId {
  const v = document.documentElement.dataset.theme as ThemeId | undefined;
  return v && THEMES.includes(v) ? v : FREE_THEME;
}

function subscribeTheme(cb: () => void): () => void {
  window.addEventListener(THEME_EVENT, cb);
  return () => window.removeEventListener(THEME_EVENT, cb);
}

/** The theme actually on screen, for the few components that render
 *  differently under Rack (the routing strip, the meter). */
export function useActiveTheme(): ThemeId {
  return useSyncExternalStore(subscribeTheme, renderedTheme, () => FREE_THEME);
}

export function setPreferredTheme(theme: ThemeId): ThemeId {
  const next: ThemeId = THEMES.includes(theme) ? theme : FREE_THEME;
  try {
    if (next === FREE_THEME) localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);
  } catch {
    /* storage unavailable — the choice just won't survive a relaunch */
  }
  return applyTheme(activeTheme());
}

/** Re-apply the saved theme. Idempotent. */
export function syncTheme(): ThemeId {
  return applyTheme(activeTheme());
}

/**
 * v2 (NCC#452): the supporter entitlement cache is gone with the perk. Drop
 * what an older version left in storage so a signed-out device carries no
 * trace of it. The chosen theme (`nexus.theme`) is untouched, so a device that
 * had Rack cached keeps it after updating.
 */
export function dropLegacyEntitlementCache(): void {
  try {
    localStorage.removeItem('nexus.entitlement');
  } catch {
    /* storage unavailable — nothing to drop */
  }
}
