// v1.24 polish kit — B2 form containers (same API as StudyDesk and LimeLog).
//
// Sheet picks its container by tier unless told: a bottom sheet on the phone
// (handle, grows to 90 % then scrolls), a centred dialog on tablet and
// desktop (max 560 wide, 85 % tall), a full-screen page for long phone
// forms, or a side sheet in a list-detail page. Focus moves in, Tab stays
// inside, Esc and the scrim close, and focus returns to what opened it. The
// tab bar and the FAB hide while any sheet is open (overlayStore).
//
// FormSheet adds the form behaviour: a sticky action bar (Cancel + one
// primary named by its verb; the top-bar Save is on hold), "Discard changes?"
// when closing with edits, submit that focuses the first invalid field
// instead of a disabled button, and Delete at the end of an edit form,
// confirmed first.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Trash2, X } from 'lucide-react';
import { useShellTier } from '../../lib/useShell';
import { useConfirm } from '../ConfirmDialog';
import { resolveVariant, type SheetVariant } from './logic';
import { markOverlay, pushBack } from './overlayStore';
import '../../i18n/lazy/kit';
import './kit.css';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

interface SheetProps {
  open?: boolean;
  title: string;
  onClose: () => void;
  /** The sticky bottom action bar. */
  actions?: ReactNode;
  children: ReactNode;
  variant?: SheetVariant;
  bodyRef?: RefObject<HTMLDivElement | null>;
  /** FormSheet renders the sheet as the <form>. */
  as?: 'div' | 'form';
  onSubmit?: (e: FormEvent) => void;
}

export function Sheet({ open = true, title, onClose, actions, children, variant = 'auto', bodyRef, as = 'div', onSubmit }: SheetProps) {
  const { t } = useTranslation();
  const tier = useShellTier();
  const kind = resolveVariant(variant, tier);
  const ref = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const back = document.activeElement as HTMLElement | null;
    markOverlay(1);
    // Android Back closes it the way Esc does (a dirty FormSheet asks first).
    const unBack = pushBack(() => closeRef.current?.());
    const el = ref.current;
    // [data-autofocus] wins: a confirmation opens on its safe button.
    const first =
      el?.querySelector<HTMLElement>('[data-autofocus]') ??
      el?.querySelector<HTMLElement>('.kit-sheet-body ' + FOCUSABLE.split(',').join(',.kit-sheet-body ')) ??
      el?.querySelector<HTMLElement>('[aria-pressed=true]') ??
      el;
    first?.focus({ preventScroll: true });
    return () => {
      unBack();
      markOverlay(-1);
      if (back?.isConnected) back.focus?.({ preventScroll: true });
    };
  }, [open]);

  const onKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeRef.current?.();
      return;
    }
    if (e.key !== 'Tab' || !ref.current) return;
    const f = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
    if (!f.length) return;
    const a = f[0];
    const z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) {
      e.preventDefault();
      z.focus();
    } else if (!e.shiftKey && document.activeElement === z) {
      e.preventDefault();
      a.focus();
    }
  }, []);

  if (!open) return null;
  const scrimDown = (e: React.PointerEvent) => {
    if (e.target === e.currentTarget) closeRef.current?.();
  };
  if (kind === 'popover') {
    // The date popover: a focus-trapped layer over a clear scrim, no header.
    return createPortal(
      <div className="kit-scrim kit-scrim--clear" onPointerDown={scrimDown}>
        <div ref={(n) => { ref.current = n; }} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKeyDown}>
          {children}
        </div>
      </div>,
      document.body,
    );
  }
  const scrim = 'kit-scrim' + (kind === 'dialog' ? ' kit-scrim--center' : kind === 'side' ? ' kit-scrim--side' : '');
  const body = (
    <>
      {kind === 'sheet' && <div className="kit-sheet-handle" aria-hidden="true" />}
      <div className="kit-sheet-head">
        <h2 id={titleId} className="kit-sheet-title">
          {title}
        </h2>
        <button type="button" className="kit-ic-btn" onClick={() => closeRef.current?.()} aria-label={t('common.close')} title={t('common.close')}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="kit-sheet-body" ref={bodyRef}>
        {children}
      </div>
      {actions && <div className="kit-sheet-bar">{actions}</div>}
    </>
  );
  const common = {
    className: 'kit-sheet kit-sheet--' + kind,
    role: 'dialog',
    'aria-modal': true,
    'aria-labelledby': titleId,
    tabIndex: -1,
    onKeyDown,
  } as const;
  return createPortal(
    <div className={scrim} onPointerDown={scrimDown}>
      {as === 'form' ? (
        <form ref={(n) => { ref.current = n; }} {...common} onSubmit={onSubmit} noValidate>
          {body}
        </form>
      ) : (
        <div ref={(n) => { ref.current = n; }} {...common}>
          {body}
        </div>
      )}
    </div>,
    document.body,
  );
}

interface FormSheetProps {
  title: string;
  onClose: () => void;
  /** Return false (or a promise of false) when validation failed: the first
   *  field with aria-invalid=true then gets focus. */
  onSubmit: () => boolean | void | Promise<boolean | void>;
  submitLabel: string;
  dirty: boolean;
  discardText?: string;
  deleteLabel?: string;
  /** Called after the confirm dialog says yes, or at once when
   *  `deleteConfirm` is false (the caller then offers Undo, NCC#526). */
  onDelete?: () => void;
  deleteConfirm?: { message?: string; title?: string; confirmLabel?: string } | false;
  variant?: SheetVariant;
  children: ReactNode;
}

export function FormSheet({
  title, onClose, onSubmit, submitLabel, dirty, discardText,
  deleteLabel, onDelete, deleteConfirm, variant, children,
}: FormSheetProps) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const bodyRef = useRef<HTMLDivElement>(null);

  const requestClose = useCallback(async () => {
    if (dirty) {
      const ok = await confirm({
        message: discardText || t('kit.discardBody'),
        title: t('kit.discardTitle'),
        confirmLabel: t('kit.discard'),
        cancelLabel: t('kit.keepEditing'),
      });
      if (!ok) return;
    }
    onClose();
  }, [dirty, confirm, discardText, onClose, t]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onSubmit();
    if (ok === false) {
      requestAnimationFrame(() => {
        const bad = bodyRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
        bad?.scrollIntoView?.({ block: 'center' });
        bad?.focus();
      });
    }
  };

  const remove = async () => {
    if (deleteConfirm === false) {
      onDelete?.();
      return;
    }
    const c = deleteConfirm ?? {};
    const ok = await confirm({
      message: c.message || t('common.deleteItem'),
      title: c.title,
      confirmLabel: c.confirmLabel || deleteLabel || t('common.delete'),
    });
    if (ok) onDelete?.();
  };

  return (
    <Sheet
      as="form"
      title={title}
      onClose={requestClose}
      onSubmit={submit}
      variant={variant}
      bodyRef={bodyRef}
      actions={
        <>
          <button type="button" className="kit-btn kit-btn--text" onClick={requestClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="kit-btn kit-btn--primary">
            {submitLabel}
          </button>
        </>
      }
    >
      {children}
      {onDelete && (
        <button type="button" className="kit-btn kit-btn--quiet-danger kit-form-delete" onClick={remove}>
          <Trash2 size={18} aria-hidden="true" />
          {deleteLabel || t('common.delete')}
        </button>
      )}
    </Sheet>
  );
}
