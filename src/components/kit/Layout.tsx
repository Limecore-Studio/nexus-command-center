// v1.24 polish kit — B1 page header, B3 list-detail, B6 empty state and B7
// section header (design pass 2, Shared Patterns). Same props as StudyDesk
// and LimeLog: Limecore notes, v124-polish-kit-api.md.

import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChevronDown, EllipsisVertical, Plus } from 'lucide-react';
import type { ShellTier } from '../../lib/useShell';
import { Menu, type MenuItem } from './Menu';
import '../../i18n/lazy/kit';
import './kit.css';

interface PageHeaderProps {
  title: string;
  date?: string;
  back?: { label?: string; onClick: () => void };
  primary?: { label: string; onClick: () => void };
  more?: MenuItem[];
  /** The avatar, or anything else that closes the bar. */
  end?: ReactNode;
}

/**
 * One bar per page: back (subpages only) · title · date · one primary action
 * · ⋯ · `end`. The status-bar inset is the shell's (AppShell's sticky
 * .status-inset), so the bar itself never pads for it. On a crowded phone
 * bar the date hides first; the title wraps rather than truncating.
 */
export function PageHeader({ title, date, back, primary, more, end }: PageHeaderProps) {
  const { t } = useTranslation();
  const moreRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const backLabel = back?.label || t('kit.back');
  return (
    <header className={'kit-hdr' + (primary && more?.length ? ' kit-hdr--crowded' : '')}>
      {back && (
        <button type="button" className="kit-ic-btn" onClick={back.onClick} aria-label={backLabel} title={backLabel}>
          <ArrowLeft size={22} className="kit-flip" aria-hidden="true" />
        </button>
      )}
      <h1 className="kit-hdr-title">{title}</h1>
      {date && <span className="kit-hdr-date">{date}</span>}
      {primary && (
        <button type="button" className="kit-btn kit-btn--primary kit-hdr-primary" onClick={primary.onClick}>
          <Plus size={16} aria-hidden="true" />
          {primary.label}
        </button>
      )}
      {!!more?.length && (
        <>
          <button
            ref={moreRef}
            type="button"
            className="kit-ic-btn"
            aria-label={t('kit.more')}
            title={t('kit.more')}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <EllipsisVertical size={20} aria-hidden="true" />
          </button>
          {open && <Menu anchorRef={moreRef} items={more} onClose={() => setOpen(false)} />}
        </>
      )}
      {end}
    </header>
  );
}

interface ListDetailProps {
  list: ReactNode;
  detail?: ReactNode;
  /** Fills the detail pane on the wider tiers when nothing is selected. */
  empty?: ReactNode;
  listWidth?: 340 | 380;
  tier: ShellTier;
}

/**
 * B3 — a list beside its detail on tablet and desktop (list 340 or 380 wide,
 * detail capped at 720). On a phone it is one or the other: the detail when
 * there is one, else the list.
 */
export function ListDetail({ list, detail, empty = null, listWidth = 340, tier }: ListDetailProps) {
  if (tier === 'phone') return <div className="kit-ld kit-ld--phone">{detail || list}</div>;
  return (
    <div className="kit-ld" style={{ ['--kit-list-w' as string]: `${listWidth}px` }}>
      <div className="kit-ld-list">{list}</div>
      <div className="kit-ld-detail">
        <div className="kit-ld-detail-in">{detail || empty}</div>
      </div>
    </div>
  );
}

interface SectionHeaderProps {
  label: string;
  addLabel?: string;
  onAdd?: () => void;
  collapsed?: boolean;
  onToggle?: () => void;
  /** The id of the region the toggle controls. */
  id?: string;
}

/** B7 — label, a hairline that fills, and a quiet "+ Add". Collapsible when `onToggle` is given. */
export function SectionHeader({ label, addLabel, onAdd, collapsed, onToggle, id }: SectionHeaderProps) {
  return (
    <div className="kit-sec">
      {onToggle && (
        <button
          type="button"
          className={'kit-ic-btn kit-sec-toggle' + (collapsed ? ' kit-sec-toggle--shut' : '')}
          aria-expanded={!collapsed}
          aria-controls={id}
          onClick={onToggle}
          aria-label={label}
        >
          <ChevronDown size={20} aria-hidden="true" />
        </button>
      )}
      <h2 className="kit-sec-label">{label}</h2>
      <span className="kit-sec-rule" aria-hidden="true" />
      {onAdd && (
        <button type="button" className="kit-sec-add" onClick={onAdd}>
          <Plus size={16} aria-hidden="true" />
          {addLabel}
        </button>
      )}
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  /** A heading over the sentence. */
  title?: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  loading?: boolean;
}

/** B6 — one sentence and one action; three skeleton rows while loading, never "No …". */
export function EmptyState({ icon, title, text, actionLabel, onAction, loading }: EmptyStateProps) {
  const { t } = useTranslation();
  if (loading) {
    return (
      <div className="kit-skel" role="status" aria-label={t('kit.loading')}>
        <span />
        <span />
        <span />
      </div>
    );
  }
  return (
    <div className="kit-empty">
      {icon}
      {title && <h2 className="kit-empty-title">{title}</h2>}
      <p className="kit-empty-text">{text}</p>
      {onAction && (
        <button type="button" className="kit-btn" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
