import { useSyncExternalStore } from 'react';

// NCC#424 — on Android the window shrinks by the keyboard's height (Capacitor
// SystemBars pads the decor view), so anything `fixed bottom-*` rides on top
// of the keyboard: the tab bar hid New task's fields and its Save. The shell
// hides the tab bar and the FAB while a field that raises the keyboard has
// focus. Date, time and select fields open a picker, not the keyboard.
const KEYBOARD_INPUTS = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'password', 'number']);

export function raisesKeyboard(el: EventTarget | null): boolean {
  if (!el || typeof (el as Element).tagName !== 'string') return false;
  const node = el as HTMLElement;
  const tag = node.tagName;
  if (tag === 'TEXTAREA') return !(node as HTMLTextAreaElement).readOnly && !(node as HTMLTextAreaElement).disabled;
  if (tag === 'INPUT') {
    const input = node as HTMLInputElement;
    return KEYBOARD_INPUTS.has((input.getAttribute('type') ?? '').toLowerCase()) && !input.readOnly && !input.disabled;
  }
  return node.isContentEditable === true;
}

function subscribe(notify: () => void): () => void {
  // Deferred to a microtask: moving between two fields fires focusout (focus
  // on <body> for a moment) and then focusin in the same task. Reading after
  // both keeps the bar from flashing in between.
  const later = () => queueMicrotask(notify);
  document.addEventListener('focusin', later);
  document.addEventListener('focusout', later);
  return () => {
    document.removeEventListener('focusin', later);
    document.removeEventListener('focusout', later);
  };
}

const snapshot = () => raisesKeyboard(document.activeElement);

/** True while a keyboard-raising field has focus. Always false when
 *  `enabled` is false (the desktop tiers). */
export function useTextEntryFocus(enabled: boolean): boolean {
  const focused = useSyncExternalStore(subscribe, snapshot, () => false);
  return enabled && focused;
}
