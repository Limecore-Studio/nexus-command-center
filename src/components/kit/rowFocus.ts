// NCC#526: after a delete, focus goes to the next row's ⋯, else the one
// before, else the section's Add button (marked data-add).
import { useLayoutEffect, type RefObject } from 'react';

export function nextRowTarget<T>(rows: T[], gone: T, add: T | null): T | null {
  const i = rows.indexOf(gone);
  return (i < 0 ? null : (rows[i + 1] ?? rows[i - 1])) ?? add;
}

/** Runs when the row that holds `ref` goes away after its Delete was chosen.
 *  `rows` selects what counts as a row's own control. */
export function useFocusNextRow(ref: RefObject<HTMLElement | null>, deleting: RefObject<boolean>, rows = '.kit-row-more'): void {
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- read at removal time, not at mount
      if (!deleting.current || !el) return;
      const next = nextRowTarget(
        [...document.querySelectorAll<HTMLElement>(rows)],
        el,
        document.querySelector<HTMLElement>('[data-add]'),
      );
      queueMicrotask(() => {
        if (next?.isConnected) next.focus();
      });
    };
  }, [ref, deleting, rows]);
}
