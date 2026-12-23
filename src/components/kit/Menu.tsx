// v1.24 polish kit — the anchored menu and B5 row actions (same API as
// StudyDesk and LimeLog: Limecore notes, v124-polish-kit-api.md).
//
// Menu: opens under its anchor (above it when there is no room), at least as
// wide as the anchor. ↑/↓/Home/End move, Enter picks, Esc or a click outside
// closes, and focus goes back to the anchor. With `search` it heads the list
// with a filter field (PickerField uses this above ten options).
//
// Rows: tapping the row edits it; delete is the ⋯ menu, a swipe on the phone,
// or the Delete key on a focused row on desktop. Every delete goes through the
// app's confirm dialog: that is the caller's onDelete.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, EllipsisVertical, Pencil, Share2, Trash2, Search } from 'lucide-react';
import { filterOptions, moveIndex } from './logic';
import { rowKeyHandler, useSwipeDelete } from './hooks';
import { isComposing } from '../../lib/imeSubmit';
import { pushBack } from './overlayStore';
import { useFocusNextRow } from './rowFocus';
import '../../i18n/lazy/kit';
import './kit.css';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Pickers: a leading mark (the option's colour dot) and the current value. */
  mark?: ReactNode;
  selected?: boolean;
  key?: string;
}

function place(anchor: HTMLElement, width: number | undefined, height: number): CSSProperties {
  const r = anchor.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(Math.max(width ?? 0, r.width, 200), vw - 16);
  const rtl = document.documentElement.dir === 'rtl';
  let left = rtl ? r.right - w : r.left;
  left = Math.min(Math.max(8, left), vw - w - 8);
  const below = vh - r.bottom - 8;
  const above = r.top - 8;
  const up = height > below && above > below;
  return up
    ? { left, width: w, bottom: vh - r.top + 4, maxHeight: Math.min(360, above) }
    : { left, width: w, top: r.bottom + 4, maxHeight: Math.min(360, below) };
}

interface MenuProps {
  anchorRef: RefObject<HTMLElement | null>;
  items: MenuItem[];
  onClose: () => void;
  width?: number;
  search?: boolean;
  searchLabel?: string;
  /** 'menu' for actions, 'listbox' for a picker's options. */
  role?: 'menu' | 'listbox';
  label?: string;
}

export function Menu({ anchorRef, items, onClose, width, search, searchLabel, role = 'menu', label }: MenuProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const shown = useMemo(() => (search ? filterOptions(items, query) : items), [items, query, search]);
  const [active, setActive] = useState(() => Math.max(-1, items.findIndex((i) => i.selected)));
  const [pos, setPos] = useState<CSSProperties | null>(null);

  const close = useCallback(
    (refocus = true) => {
      onClose();
      if (refocus) anchorRef.current?.focus();
    },
    [onClose, anchorRef],
  );

  // Android Back closes the menu, as Esc does (NCC#437).
  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => pushBack(() => closeRef.current()), []);

  useLayoutEffect(() => {
    const a = anchorRef.current;
    if (!a) return undefined;
    const update = () => setPos(place(a, width, ref.current?.scrollHeight ?? 240));
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [anchorRef, width, shown.length]);

  // Focus moves in once the menu is placed: before that it is
  // visibility:hidden, and a hidden element cannot take focus.
  const focused = useRef(false);
  useEffect(() => {
    if (!pos || focused.current) return;
    focused.current = true;
    (search ? inputRef.current : ref.current)?.focus({ preventScroll: true });
  }, [pos, search]);

  useEffect(() => {
    const away = (e: Event) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !anchorRef.current?.contains(target)) close(false);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [search, anchorRef, close]);

  useEffect(() => {
    // Keep the active option in view; a picker opens scrolled to its value.
    ref.current?.querySelector('[data-active=true]')?.scrollIntoView?.({ block: 'nearest' });
  }, [active, pos]);

  const pick = (item: MenuItem | undefined) => {
    if (item && !item.disabled) {
      // Close first, so focus is back on the anchor before the action runs:
      // a confirm it opens then returns focus to the ⋯, not to a menu item
      // that no longer exists.
      close();
      item.onSelect();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    // While an IME composes in the search field, its keys (Enter commits the
    // text, Esc cancels it) belong to the IME, not the menu.
    if (isComposing(e)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      close(false);
      return;
    }
    // ime-ok: composition already returned at the top of this handler.
    if (e.key === 'Enter') {
      e.preventDefault();
      pick(shown[active]);
      return;
    }
    const next = moveIndex(shown, active, e.key);
    if (next !== active) {
      e.preventDefault();
      setActive(next);
    }
  };

  const itemRole = role === 'listbox' ? 'option' : 'menuitem';
  return createPortal(
    <div
      ref={ref}
      className="kit-menu"
      role={role}
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKey}
      style={pos ? { ...pos, visibility: 'visible' } : { visibility: 'hidden', top: 0, left: 0 }}
    >
      {search && (
        <label className="kit-menu-search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            placeholder={searchLabel}
            aria-label={searchLabel}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
          />
        </label>
      )}
      {shown.map((item, i) => (
        <button
          key={item.key ?? item.label}
          type="button"
          role={itemRole}
          tabIndex={-1}
          className={'kit-menu-item' + (item.danger ? ' kit-menu-item--danger' : '')}
          aria-selected={role === 'listbox' ? !!item.selected : undefined}
          data-active={i === active}
          disabled={item.disabled}
          onMouseEnter={() => setActive(i)}
          onClick={() => pick(item)}
        >
          {item.mark}
          <span className="kit-grow">{item.label}</span>
          {item.selected && <Check size={18} aria-hidden="true" />}
        </button>
      ))}
      {!shown.length && <div className="kit-menu-none">{t('kit.noMatches')}</div>}
    </div>,
    document.body,
  );
}

interface RowActionsProps {
  /** The row's name, for "Actions for {name}". */
  label: string;
  onEdit?: () => void;
  onDelete?: () => void;
  onShare?: () => void;
  /** Further actions, between Edit and Delete. */
  extra?: MenuItem[];
  editLabel?: string;
  deleteLabel?: string;
}

/** The ⋯ on a row: Edit and Delete… (always visible on a phone, on hover or
 *  focus on desktop). Delete is last, in the danger colour; the caller decides
 *  whether it asks or offers Undo. */
export function RowActions({ label, onEdit, onDelete, onShare, extra, editLabel, deleteLabel }: RowActionsProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const deleting = useRef(false);
  useFocusNextRow(ref, deleting);
  const items: MenuItem[] = [
    ...(onEdit ? [{ label: editLabel || t('common.edit'), onSelect: onEdit, mark: <Pencil size={18} aria-hidden="true" /> }] : []),
    ...(onShare ? [{ label: t('common.share'), onSelect: onShare, mark: <Share2 size={18} aria-hidden="true" /> }] : []),
    ...(extra ?? []),
    ...(onDelete
      ? [{
          label: deleteLabel || t('common.delete'),
          onSelect: () => {
            deleting.current = true;
            onDelete();
          },
          danger: true,
          mark: <Trash2 size={18} aria-hidden="true" />,
        }]
      : []),
  ];
  if (!onEdit && !onShare && !onDelete && !extra?.length) return null;
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="kit-ic-btn kit-row-more"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('kit.actionsFor', { name: label })}
        title={t('kit.more')}
        onClick={(e) => {
          e.stopPropagation();
          deleting.current = false;
          setOpen((o) => !o);
        }}
      >
        <EllipsisVertical size={20} aria-hidden="true" />
      </button>
      {open && <Menu anchorRef={ref} items={items} label={t('kit.actionsFor', { name: label })} onClose={() => setOpen(false)} />}
    </>
  );
}

interface ListRowProps extends RowActionsProps {
  onDelete: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * A list row with all of B5 wired: the row body is one button that opens the
 * edit form; the ⋯ sits beside it (not inside, so there are no nested
 * controls); swipe reveals Delete on the phone; Delete on a focused row asks.
 */
export function ListRow({ label, onEdit, onDelete, editLabel, deleteLabel, children, className = '' }: ListRowProps) {
  const { t } = useTranslation();
  const swipe = useSwipeDelete(Boolean(onDelete));
  return (
    <div className={'kit-row kit-swipe ' + className}>
      {swipe.open && (
        <button
          type="button"
          className="kit-swipe-panel"
          onClick={() => {
            swipe.close();
            onDelete();
          }}
        >
          {deleteLabel || t('common.delete')}
        </button>
      )}
      <div className="kit-swipe-body kit-row-in" style={swipe.style} {...swipe.handlers}>
        <button type="button" className="kit-row-main" onClick={onEdit} onKeyDown={rowKeyHandler({ onDelete })}>
          {children}
        </button>
        <RowActions label={label} onEdit={onEdit} onDelete={onDelete} editLabel={editLabel} deleteLabel={deleteLabel} />
      </div>
    </div>
  );
}
