// v1.24 polish kit — B2 picker, date and time fields (same API as StudyDesk
// and LimeLog). They replace NCC's native <select>s, one screen at a time.
//
// PickerField looks like a text field with a chevron and an optional leading
// mark (an account's colour dot). Phone: a sheet listing the options as
// radios. Tablet and desktop: a menu anchored under the field, the field's
// width (min 240). Above ten options both get a search field first.
//
// DateField shows the date the locale's way (weekday, day, month; the year
// only when it isn't this year), with a calendar icon and no chevron.
// Phone: a date sheet with quick chips, a month grid and Cancel / Set date.
// Wider tiers: a popover calendar that picks on click.

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar as CalendarIcon, Check, ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useShellTier } from '../../lib/useShell';
import { formatLocale, localDateKey, parseDateLocal } from '../../utils/formatters';
import { Field } from './Fields';
import { Menu } from './Menu';
import { Sheet } from './Overlay';
import { fieldDate, filterOptions, monthGrid, needsSearch, quickDates, weekStartFor, withinBounds, type Option } from './logic';
import '../../i18n/lazy/kit';
import './kit.css';

const dot = (c?: string): ReactNode => (c ? <span className="kit-dot rounded-full" style={{ background: c }} aria-hidden="true" /> : null);

interface PickerFieldProps<V extends string> {
  label: string;
  value: V | null | undefined;
  options: Option<V>[];
  onChange: (v: V) => void;
  placeholder?: string;
  helper?: string;
  error?: string;
  onBlur?: () => void;
}

export function PickerField<V extends string>({ label, value, options, onChange, placeholder, helper, error, onBlur }: PickerFieldProps<V>) {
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
    onBlur?.();
  };
  const shown = filterOptions(options, query);

  return (
    <Field label={label} helper={helper} error={error}>
      {(a) => (
        <>
          <button ref={ref} type="button" className="kit-box" {...a} aria-haspopup={tier === 'phone' ? 'dialog' : 'listbox'}
            aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {dot(current?.mark)}
            <span className={'kit-box-value' + (current ? '' : ' kit-box-value--empty')}>{current ? current.label : placeholder || t('kit.choose')}</span>
            <ChevronDown size={20} aria-hidden="true" />
          </button>
          {open && tier !== 'phone' && (
            <Menu anchorRef={ref} role="listbox" label={label} width={240} search={search} searchLabel={searchLabel} onClose={close}
              items={options.map((o) => ({ key: o.value, label: o.label, mark: dot(o.mark), selected: o.value === value, onSelect: () => onChange(o.value) }))} />
          )}
          {open && tier === 'phone' && (
            <Sheet title={label} onClose={close}>
              {search && (
                <label className="kit-menu-search kit-menu-search--flush">
                  <Search size={18} aria-hidden="true" />
                  <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={searchLabel} aria-label={searchLabel} />
                </label>
              )}
              <div role="listbox" aria-label={label} className="kit-optlist">
                {shown.map((o) => (
                  <button key={o.value} type="button" role="option" aria-selected={o.value === value} className="kit-menu-item kit-opt"
                    ref={o.value === value ? (n) => n?.scrollIntoView?.({ block: 'center' }) : undefined}
                    onClick={() => {
                      onChange(o.value);
                      close();
                    }}>
                    {dot(o.mark)}
                    <span className="kit-grow">{o.label}</span>
                    {o.value === value && <Check size={18} aria-hidden="true" />}
                  </button>
                ))}
                {!shown.length && <div className="kit-menu-none">{t('kit.noMatches')}</div>}
              </div>
            </Sheet>
          )}
        </>
      )}
    </Field>
  );
}

interface CalendarProps {
  value: string | null | undefined;
  onPick: (iso: string) => void;
  min?: string;
  max?: string;
  quick?: boolean;
}

/** The month grid with quick chips. `onPick` gets a YYYY-MM-DD string. The month's
 *  name opens a list of years, for a date that is years away (a bond's maturity). */
export function Calendar({ value, onPick, min, max, quick = true }: CalendarProps) {
  const { t } = useTranslation();
  const locale = formatLocale();
  const today = localDateKey(new Date());
  const anchor = parseDateLocal(value || today);
  const [view, setView] = useState({ y: anchor.getFullYear(), m: anchor.getMonth() });
  const [years, setYears] = useState(false);
  const thisYear = new Date().getFullYear();
  const firstYear = Math.min(view.y, min ? Number(min.slice(0, 4)) : thisYear - 30);
  const lastYear = Math.max(view.y, max ? Number(max.slice(0, 4)) : thisYear + 50);
  const cells = monthGrid(view.y, view.m, weekStartFor(locale));
  const dows = cells.slice(0, 7).map((c) => ({
    short: parseDateLocal(c.iso).toLocaleDateString(locale, { weekday: 'narrow' }),
    long: parseDateLocal(c.iso).toLocaleDateString(locale, { weekday: 'long' }),
  }));
  const title = new Date(view.y, view.m, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const shift = (d: number) =>
    setView(({ y, m }) => {
      const n = new Date(y, m + d, 1);
      return { y: n.getFullYear(), m: n.getMonth() };
    });
  const pick = (iso: string) => {
    const p = parseDateLocal(iso);
    setView({ y: p.getFullYear(), m: p.getMonth() });
    setYears(false);
    onPick(iso);
  };
  return (
    <div className="kit-cal">
      {quick && (
        <div className="kit-cal-quick" role="radiogroup" aria-label={t('kit.chooseDate')}>
          {quickDates(today).map((q) => (
            <button key={q.id} type="button" className="kit-chip" role="radio" aria-checked={value === q.value}
              disabled={!withinBounds(q.value, min, max)} onClick={() => pick(q.value)}>
              {t('kit.' + q.id)}
            </button>
          ))}
        </div>
      )}
      <div className="kit-cal-head">
        <button type="button" className="kit-ic-btn" disabled={years} onClick={() => shift(-1)} aria-label={t('kit.prevMonth')}>
          <ChevronLeft size={20} className="kit-flip" aria-hidden="true" />
        </button>
        <button type="button" className="kit-cal-month" aria-expanded={years} onClick={() => setYears((o) => !o)}>
          <span aria-live="polite">{title}</span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        <button type="button" className="kit-ic-btn" disabled={years} onClick={() => shift(1)} aria-label={t('kit.nextMonth')}>
          <ChevronRight size={20} className="kit-flip" aria-hidden="true" />
        </button>
      </div>
      {years && (
        <div className="kit-cal-years" role="group" aria-label={title}>
          {Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i).map((y) => (
            <button key={y} type="button" className="kit-cal-day" aria-pressed={y === view.y}
              ref={y === view.y ? (n) => n?.scrollIntoView?.({ block: 'center' }) : undefined}
              onClick={() => {
                setView(({ m }) => ({ y, m }));
                setYears(false);
              }}>
              {new Date(y, 0, 1).toLocaleDateString(locale, { year: 'numeric' })}
            </button>
          ))}
        </div>
      )}
      {!years && <div className="kit-cal-grid" role="group" aria-label={title}>
        {dows.map((d, i) => (
          <abbr key={i} className="kit-cal-dow" title={d.long}>
            {d.short}
          </abbr>
        ))}
        {cells.map((c) => (
          <button key={c.iso} type="button" aria-pressed={c.iso === value} disabled={!withinBounds(c.iso, min, max)}
            className={'kit-cal-day' + (c.inMonth ? '' : ' kit-cal-day--out') + (c.iso === today ? ' kit-cal-day--today' : '')}
            aria-label={parseDateLocal(c.iso).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            onClick={() => pick(c.iso)}>
            {c.day}
          </button>
        ))}
      </div>}
    </div>
  );
}

function Popover({ anchorRef, onClose, label, children }: { anchorRef: RefObject<HTMLElement | null>; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Placed straight on the node: under the field, kept on screen.
    const r = anchorRef.current?.getBoundingClientRect();
    const el = ref.current;
    if (!r || !el) return;
    const rtl = document.documentElement.dir === 'rtl';
    el.style.top = Math.max(8, Math.min(r.bottom + 4, window.innerHeight - el.offsetHeight - 8)) + 'px';
    el.style.left = Math.max(8, Math.min(rtl ? r.right - el.offsetWidth : r.left, window.innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.visibility = 'visible';
  }, [anchorRef]);
  return (
    <Sheet variant="popover" title={label} onClose={onClose}>
      <div ref={ref} className="kit-pop" style={{ visibility: 'hidden' }}>
        {children}
      </div>
    </Sheet>
  );
}

interface DateFieldProps {
  label: string;
  /** YYYY-MM-DD */
  value: string | null | undefined;
  onChange: (iso: string) => void;
  /** Today / Tomorrow / Next week chips. */
  quick?: boolean;
  min?: string;
  max?: string;
  helper?: string;
  error?: string;
  onBlur?: () => void;
  /** For a date that may be left empty: a button that empties it again. */
  onClear?: () => void;
  clearLabel?: string;
  /** Shown while empty, where "Choose a date" is too long for the field. */
  placeholder?: string;
}

export function DateField({ label, value, onChange, quick = true, min, max, helper, error, onBlur, onClear, clearLabel, placeholder }: DateFieldProps) {
  const { t } = useTranslation();
  const tier = useShellTier();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const locale = formatLocale();
  const close = () => {
    setOpen(false);
    onBlur?.();
  };
  const clear = onClear && value && (
    <button type="button" className="kit-btn kit-btn--text" onClick={() => {
      onClear();
      close();
    }}>
      {clearLabel ?? t('kit.clearDate')}
    </button>
  );
  return (
    <Field label={label} helper={helper} error={error}>
      {(a) => (
        <>
          <button ref={ref} type="button" className="kit-box" {...a} aria-haspopup="dialog" aria-expanded={open}
            onClick={() => {
              setDraft(value);
              setOpen(true);
            }}>
            <CalendarIcon size={20} aria-hidden="true" />
            <span className={'kit-box-value' + (value ? '' : ' kit-box-value--empty')}>{value ? fieldDate(value, locale) : placeholder ?? t('kit.chooseDate')}</span>
          </button>
          {open && tier === 'phone' && (
            <Sheet title={label} onClose={close} actions={
              <>
                <button type="button" className="kit-btn kit-btn--text" onClick={close}>
                  {t('common.cancel')}
                </button>
                <button type="button" className="kit-btn kit-btn--primary" disabled={!draft}
                  onClick={() => {
                    if (draft) onChange(draft);
                    close();
                  }}>
                  {t('kit.setDate')}
                </button>
              </>
            }>
              <Calendar value={draft} onPick={setDraft} min={min} max={max} quick={quick} />
              {clear}
            </Sheet>
          )}
          {open && tier !== 'phone' && (
            <Popover anchorRef={ref} onClose={close} label={label}>
              <Calendar value={value} min={min} max={max} quick={quick}
                onPick={(iso) => {
                  onChange(iso);
                  close();
                }} />
              {clear}
            </Popover>
          )}
        </>
      )}
    </Field>
  );
}

interface TimeFieldProps {
  label: string;
  /** HH:MM */
  value: string | null | undefined;
  onChange: (hhmm: string) => void;
  helper?: string;
  error?: string;
  onBlur?: () => void;
  step?: number;
}

/** The native time input, dressed as a field: the platform picker is the right one here. */
export function TimeField({ label, value, onChange, helper, error, onBlur, step }: TimeFieldProps) {
  return (
    <Field label={label} helper={helper} error={error}>
      <input className="kit-input" type="time" value={value || ''} step={step} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
    </Field>
  );
}
