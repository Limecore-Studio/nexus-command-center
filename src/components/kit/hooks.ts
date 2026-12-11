// v1.24 polish kit — hooks and handlers, in their own module so component
// files export components only (React fast refresh). Mirrors StudyDesk's
// src/lib/kit/hooks.js.
import { useCallback, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { firstError, isDirty } from './logic';

/** onKeyDown for a focusable row: Enter or Space edits, Delete or Backspace deletes (after the caller's confirm). */
export function rowKeyHandler({ onEdit, onDelete }: { onEdit?: () => void; onDelete?: () => void }) {
  return (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if ((e.key === 'Enter' || e.key === ' ') && onEdit) {
      e.preventDefault();
      onEdit();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && onDelete) {
      e.preventDefault();
      onDelete();
    }
  };
}

const REVEAL = 96;

/**
 * Swipe-to-delete on the phone: dragging the row toward the start (left in
 * LTR, right in RTL) past half the panel reveals a 96 px Delete; tapping it
 * calls onDelete, which confirms. Vertical scrolling is left alone.
 */
export function useSwipeDelete(enabled = true) {
  const [open, setOpen] = useState(false);
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; dx: number } | null>(null);
  const sign = () => (document.documentElement.dir === 'rtl' ? 1 : -1);
  const handlers = enabled
    ? {
        onPointerDown: (e: PointerEvent) => {
          if (e.pointerType !== 'mouse') start.current = { x: e.clientX, y: e.clientY, dx: open ? REVEAL : 0 };
        },
        onPointerMove: (e: PointerEvent) => {
          const s = start.current;
          if (!s) return;
          const moved = (e.clientX - s.x) * sign();
          if (Math.abs(e.clientY - s.y) > Math.abs(e.clientX - s.x) && !dx) {
            start.current = null;
            return;
          }
          setDx(Math.max(0, Math.min(REVEAL, s.dx + moved)));
        },
        onPointerUp: () => {
          if (start.current) {
            setOpen(dx > REVEAL / 2);
            setDx(0);
          }
          start.current = null;
        },
        onPointerCancel: () => {
          start.current = null;
          setDx(0);
        },
      }
    : {};
  const offset = dx || (open ? REVEAL : 0);
  const style: CSSProperties = { transform: offset ? `translateX(${offset * sign()}px)` : undefined };
  return { open, close: () => setOpen(false), handlers, style };
}

/**
 * Form state with B2 validation: an error shows once its field was left
 * (blur) or after a submit; `submit()` returns false when anything is
 * invalid (FormSheet then focuses the first invalid field).
 */
export function useKitForm<T extends Record<string, unknown>>(
  initial: T,
  validate: (values: T) => Partial<Record<keyof T & string, string | undefined>> = () => ({}),
) {
  const [start] = useState(initial);
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState<Partial<Record<keyof T & string, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const errors = useMemo(() => validate(values) || {}, [validate, values]);
  const shown = useMemo(() => {
    const out: Partial<Record<keyof T & string, string>> = {};
    for (const k of Object.keys(errors) as (keyof T & string)[]) {
      if (errors[k] && (submitted || touched[k])) out[k] = errors[k];
    }
    return out;
  }, [errors, touched, submitted]);
  const set = useCallback(<K extends keyof T & string>(name: K, v: T[K]) => setValues((s) => ({ ...s, [name]: v })), []);
  const blur = useCallback((name: keyof T & string) => setTouched((s) => (s[name] ? s : { ...s, [name]: true })), []);
  const submit = useCallback(
    (order?: (keyof T & string)[]) => {
      setSubmitted(true);
      return firstError(errors as Record<string, string | undefined>, order) === null;
    },
    [errors],
  );
  return { values, set, blur, errors: shown, submit, dirty: isDirty(start, values) };
}
