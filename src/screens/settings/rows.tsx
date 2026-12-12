// v1.24 (NCC#423) — the Settings row patterns (design pass 2, Settings
// Components): group, list row, switch row, status row, ⓘ sheet. Every
// on/off is a switch; a choice among three or more opens a picker; read-only
// facts are status rows; supporting text is one line, the rest sits behind ⓘ.

import { useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, ChevronRight, ExternalLink, Info, Search } from 'lucide-react';
import { Sheet } from '../../components/kit/Overlay';
import { Menu } from '../../components/kit/Menu';
import { filterOptions, needsSearch, type Option } from '../../components/kit/logic';
import { useShellTier } from '../../lib/useShell';
import { haptic } from '../../lib/haptic';
import './settings.css';

export type Tone = 'ok' | 'warn' | 'danger' | 'muted';

export function Group({ label, foot, raised, children }: { label?: string; foot?: ReactNode; raised?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <section className="set-group" aria-labelledby={label ? id : undefined}>
      {label && (
        <h3 id={id} className="set-group-label">
          {label}
        </h3>
      )}
      <div className={'set-card' + (raised ? ' set-card--raised' : '')}>{children}</div>
      {foot && <p className="set-foot">{foot}</p>}
    </section>
  );
}

interface RowProps {
  icon?: ReactNode;
  title: string;
  sub?: ReactNode;
  value?: ReactNode;
  /** Mono value (figures, emails). */
  mono?: boolean;
  /** Top-level rows stack the value under the title. */
  stacked?: boolean;
  onClick?: () => void;
  href?: string;
  /** Opens a subpage: chevron. */
  nav?: boolean;
  tone?: 'ink' | 'danger';
  current?: boolean;
  disabled?: boolean;
  indent?: boolean;
  info?: { title: string; body: ReactNode };
  trail?: ReactNode;
}

export function Row({ icon, title, sub, value, mono, stacked, onClick, href, nav, tone, current, disabled, indent, info, trail }: RowProps) {
  const cls =
    'set-row' +
    (sub || (stacked && value) ? ' set-row--two' : '') +
    (tone ? ' set-row--' + tone : '') +
    (disabled ? ' set-row--off' : '') +
    (indent ? ' set-row--indent' : '');
  const valueEl = value != null && value !== '' && (
    <span className={(stacked ? 'set-sub' : 'set-value') + (mono ? ' set-mono' : '')}>{value}</span>
  );
  const inner = (
    <>
      {icon && <span className="set-icon" aria-hidden="true">{icon}</span>}
      <span className="set-text">
        <span className="set-title">{title}</span>
        {sub && <span className="set-sub">{sub}</span>}
        {stacked && valueEl}
      </span>
      {!stacked && valueEl}
      {trail}
      {href && <ExternalLink size={18} className="set-chev" aria-hidden="true" />}
      {nav && <ChevronRight size={20} className="set-chev" aria-hidden="true" />}
    </>
  );
  if (href) {
    return (
      <a className={cls} href={href} target="_blank" rel="noopener noreferrer">
        {inner}
      </a>
    );
  }
  if (onClick) {
    return (
      <div className="set-row-wrap">
        <button type="button" className={cls} onClick={onClick} disabled={disabled} aria-current={current ? 'page' : undefined}>
          {inner}
        </button>
        {info && <InfoButton {...info} />}
      </div>
    );
  }
  return (
    <div className={cls}>
      {inner}
      {info && <InfoButton {...info} />}
    </div>
  );
}

/** The whole row toggles; role="switch" with its checked state. */
export function SwitchRow({
  title,
  sub,
  checked,
  onChange,
  disabled,
  indent,
  info,
}: {
  title: string;
  sub?: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  indent?: boolean;
  info?: { title: string; body: ReactNode };
}) {
  const id = useId();
  return (
    <div className={'set-row' + (sub ? ' set-row--two' : '') + (disabled ? ' set-row--off' : '') + (indent ? ' set-row--indent' : '')}>
      <label className="set-text" htmlFor={id} style={{ cursor: disabled ? 'default' : 'pointer' }}>
        <span className="set-title">{title}</span>
        {sub && <span className="set-sub">{sub}</span>}
      </label>
      {info && <InfoButton {...info} />}
      <span className="set-switch">
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-describedby={undefined}
          onChange={(e) => {
            haptic.light(); // v1.22 (limecore#130)
            onChange(e.target.checked);
          }}
        />
        <span className="set-switch-track rounded-full" aria-hidden="true" />
        <span className="set-switch-thumb rounded-full" aria-hidden="true">
          <Check size={14} strokeWidth={3} />
        </span>
      </span>
    </div>
  );
}

/** Dot + the word that names the state. No chevron unless it opens detail. */
export function StatusRow({
  title,
  tone = 'muted',
  value,
  onClick,
  info,
  icon,
}: {
  title: string;
  tone?: Tone;
  value: string;
  onClick?: () => void;
  info?: { title: string; body: ReactNode };
  icon?: ReactNode;
}) {
  return (
    <Row
      icon={icon}
      title={title}
      onClick={onClick}
      nav={!!onClick}
      info={info}
      value={<StatusValue tone={tone} value={value} />}
    />
  );
}

export function StatusValue({ tone, value }: { tone: Tone; value: string }) {
  return (
    <span className="set-status">
      <span className={'set-dot rounded-full set-dot--' + tone} aria-hidden="true" />
      {value}
    </span>
  );
}

/** ⓘ: holds the long explanation that used to sit under the control. */
export function InfoButton({ title, body }: { title: string; body: ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const label = t('setx.infoFor', { name: title });
  return (
    <>
      <button type="button" className="set-info" aria-label={label} title={label} onClick={() => setOpen(true)}>
        <Info size={20} aria-hidden="true" />
      </button>
      {open && (
        <Sheet
          title={title}
          onClose={() => setOpen(false)}
          actions={
            <button type="button" className="kit-btn kit-btn--primary" onClick={() => setOpen(false)}>
              {t('setx.gotIt')}
            </button>
          }
        >
          <div className="set-del-body">{body}</div>
        </Sheet>
      )}
    </>
  );
}

/**
 * A value row: three or more choices. Phone: a picker sheet with a radio per
 * option, selecting applies and closes, Cancel at the end. Wider tiers: an
 * anchored menu under the row.
 */
export function PickerRow<V extends string>({
  icon,
  title,
  sub,
  sheetTitle,
  options,
  value,
  onChange,
  disabled,
  indent,
}: {
  icon?: ReactNode;
  title: string;
  sub?: ReactNode;
  /** The sheet's own question, when it says more than the row title. */
  sheetTitle?: string;
  options: (Option<V> & { lang?: string })[];
  value: V;
  onChange: (v: V) => void;
  disabled?: boolean;
  indent?: boolean;
}) {
  const { t } = useTranslation();
  const tier = useShellTier();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const current = options.find((o) => o.value === value);
  const search = needsSearch(options);
  const searchLabel = t('kit.search', { count: options.length });
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const shown = filterOptions(options, query);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={'set-row' + (sub ? ' set-row--two' : '') + (disabled ? ' set-row--off' : '') + (indent ? ' set-row--indent' : '')}
        disabled={disabled}
        aria-haspopup={tier === 'phone' ? 'dialog' : 'listbox'}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {icon && <span className="set-icon" aria-hidden="true">{icon}</span>}
        <span className="set-text">
          <span className="set-title">{title}</span>
          {sub && <span className="set-sub">{sub}</span>}
        </span>
        <span className="set-value">{current?.label ?? '—'}</span>
        <ChevronDown size={18} className="set-chev" aria-hidden="true" />
      </button>
      {open && tier !== 'phone' && (
        <Menu
          anchorRef={ref}
          role="listbox"
          label={sheetTitle ?? title}
          width={260}
          search={search}
          searchLabel={searchLabel}
          onClose={close}
          items={options.map((o) => ({ key: o.value, label: o.label, selected: o.value === value, onSelect: () => onChange(o.value) }))}
        />
      )}
      {open && tier === 'phone' && (
        <Sheet
          title={sheetTitle ?? title}
          onClose={close}
          actions={
            <button type="button" className="kit-btn" onClick={close}>
              {t('common.cancel')}
            </button>
          }
        >
          {search && (
            <label className="kit-menu-search kit-menu-search--flush">
              <Search size={18} aria-hidden="true" />
              <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={searchLabel} aria-label={searchLabel} />
            </label>
          )}
          <div role="listbox" aria-label={sheetTitle ?? title} className="kit-optlist">
            {shown.map((o) => {
              const on = o.value === value;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={on}
                  data-autofocus={on || undefined}
                  className="kit-menu-item kit-opt"
                  ref={on ? (n) => n?.scrollIntoView?.({ block: 'center' }) : undefined}
                  onClick={() => {
                    close();
                    if (!on) onChange(o.value);
                  }}
                >
                  <span className={'set-radio rounded-full' + (on ? ' set-radio--on' : '')} aria-hidden="true" />
                  <span className="kit-grow" lang={o.lang}>{o.label}</span>
                </button>
              );
            })}
            {!shown.length && <div className="kit-menu-none">{t('kit.noMatches')}</div>}
          </div>
        </Sheet>
      )}
    </>
  );
}
