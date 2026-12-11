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
