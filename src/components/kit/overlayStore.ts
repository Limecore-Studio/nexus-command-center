// v1.24 polish kit — how many kit overlays (sheets, dialogs) are open. The
// shell hides the tab bar and the FAB while any is (Build Order step 5).
// Tiny on purpose: AppShell imports it at startup; the kit itself is lazy.
import { useSyncExternalStore } from 'react';

let open = 0;
const subs = new Set<() => void>();

export function markOverlay(delta: 1 | -1): void {
  open = Math.max(0, open + delta);
  subs.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

export function useOverlayOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open > 0, () => false);
}

// v1.24 (NCC#437): Android Back. Each open kit overlay (Sheet, Menu, the
// confirm dialog) pushes how it closes, exactly as its Esc does; Back runs the
// topmost. Opened later = on top, so a confirm over a form sheet goes first.
type BackHandler = () => void;
const backStack: BackHandler[] = [];

/** Register how an open overlay closes on Back; returns the unregister. */
export function pushBack(handler: BackHandler): () => void {
  const entry: BackHandler = () => handler();
  backStack.push(entry);
  return () => {
    const i = backStack.lastIndexOf(entry);
    if (i >= 0) backStack.splice(i, 1);
  };
}

/** What Back does: close the topmost overlay, else go back, else exit. */
export function handleBack(nav: { canGoBack: boolean; back: () => void; exit: () => void }): 'overlay' | 'back' | 'exit' {
  const top = backStack[backStack.length - 1];
  if (top) {
    top();
    return 'overlay';
  }
  if (nav.canGoBack) {
    nav.back();
    return 'back';
  }
  nav.exit();
  return 'exit';
}
