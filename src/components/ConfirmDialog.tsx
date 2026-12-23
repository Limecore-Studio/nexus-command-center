// In-app replacement for window.confirm().
//
// On Android WebView the native dialog is the OS dialog, which means its
// buttons are in the *OS* language rather than the app's — a user running the
// app in Hindi got a translated message with English "OK / Cancel" — it renders
// LTR even under dir="rtl", it shows the package name as its title, and it
// blocks the JS thread. It was the last place the ten-language and RTL work
// visibly leaked.
//
// The API is deliberately promise-based and shaped like the thing it replaces,
// so a call site changes from
//     if (!confirm(msg)) return;
// to
//     if (!(await confirm({ message: msg }))) return;
// and nothing else about the surrounding logic moves.

import {
  createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { haptic } from '../lib/haptic';
import { whenLocked } from '../store/useAuthStore';
import { pushBack } from './kit/overlayStore';
import { splitQuestion } from './kit/splitQuestion';
import './kit/kit.css';

interface ConfirmOptions {
  message: string;
  /** The question. Without it, the message is split at its first question
   *  mark: the question is the heading, what follows is the body. */
  title?: string;
  /** The verb from the question ("Delete"), never "OK" or "Confirm". */
  confirmLabel: string;
  /** Defaults to common.cancel. */
  cancelLabel?: string;
  /** Renders the confirm button in the danger colour. Default true — every
   *  current caller guards a destructive action. */
  destructive?: boolean;
  /** v1.21.1 — a notice: one button, no cancel. */
  alert?: boolean;
}

type Confirm = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

// eslint-disable-next-line react-refresh/only-export-components -- hook is tightly coupled to ConfirmContext defined above, not worth splitting into its own file
export function useConfirm(): Confirm {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside <ConfirmProvider>');
  return ctx;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [pending, setPending] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  // v1.24 polish (B4): focus goes back to what had it when the dialog
  // opened, so "Keep editing" lands back inside the form sheet (and its Esc
  // and Tab trap keep working).
  const opener = useRef<HTMLElement | null>(null);
  const restore = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const messageId = useId();

  const confirm = useCallback<Confirm>((opts) => {
    // A tap or click that didn't focus its button (Safari, synthetic clicks)
    // leaves the body focused; fall back to the open sheet, if there is one,
    // so focus never drops out of it.
    const active = document.activeElement as HTMLElement | null;
    const sheets = document.querySelectorAll<HTMLElement>('[role=dialog]');
    opener.current = active && active !== document.body ? active : (sheets[sheets.length - 1] ?? null);
    setPending(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setPending(null);
    restore.current = opener.current;
    opener.current = null;
  }, []);
  // Focus goes back once the dialog is really gone. Android Back (NCC#437)
  // cancels from outside a React event, where the close commits later than
  // a requestAnimationFrame: focus restored before that was pulled back into
  // the closing dialog and then dropped to the page.
  useEffect(() => {
    if (pending) return;
    const back = restore.current;
    restore.current = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
  }, [pending]);

  // Esc cancels; Tab stays inside the dialog.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      settle(false);
      return;
    }
    if (e.key !== 'Tab' || !panel.current) return;
    const f = [...panel.current.querySelectorAll<HTMLElement>('button:not([disabled])')];
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // v1.22: the provider sits outside the app lock, so a dialog open when the
  // app locks would stay usable over the lock screen. Locking answers it
  // "cancel": it closes, and the action waiting on it does not run.
  useEffect(() => whenLocked(() => settle(false)), [settle]);
  // Android Back cancels, as Esc does; it is on top of any sheet (NCC#437).
  useEffect(() => (pending ? pushBack(() => settle(false)) : undefined), [pending, settle]);

  const value = useMemo(() => confirm, [confirm]);

  // A notice has no question: it is read as it is.
  const { heading, body } = !pending
    ? { heading: '', body: '' }
    : pending.title
      ? { heading: pending.title, body: pending.message }
      : pending.alert
        ? { heading: '', body: pending.message }
        : splitQuestion(pending.message);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {pending && (
        <div
          className="kit-confirm-scrim z-[60]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={heading ? titleId : undefined}
          aria-label={heading ? undefined : body}
          aria-describedby={heading && body ? messageId : undefined}
          onKeyDown={onKeyDown}
          // Dismissing by backdrop is a cancel, matching the native dialog.
          onClick={() => settle(false)}
        >
          <div ref={panel} className="kit-confirm" onClick={(e) => e.stopPropagation()}>
            {heading && <h2 id={titleId}>{heading}</h2>}
            {body && <p id={messageId}>{body}</p>}
            <div className={'kit-confirm-bar' + (pending.alert ? ' kit-confirm-bar--one' : '')}>
              {!pending.alert && (
                <button
                  type="button"
                  className="kit-btn"
                  onClick={() => settle(false)}
                  // v1.24 polish (B4): focus starts on the safe answer, so a
                  // stray Enter never confirms a delete or a discard.
                  autoFocus
                >
                  {pending.cancelLabel ?? t('common.cancel')}
                </button>
              )}
              <button
                type="button"
                className={`kit-btn ${pending.destructive === false ? 'kit-btn--primary' : 'kit-btn--danger'}`}
                onClick={() => {
                  // v1.22 (limecore#130): confirming a destructive action.
                  if (!pending.alert && pending.destructive !== false) haptic.warning();
                  settle(true);
                }}
                // A notice has no Cancel: its one button takes focus.
                autoFocus={!!pending.alert}
              >
                {pending.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
