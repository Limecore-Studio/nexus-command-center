// v1.24 polish kit — B2 fields and choice controls (same API as StudyDesk
// and LimeLog).
//
// Field owns the label (always visible, above the box), helper text and the
// error; it hands the control its id, aria-describedby and aria-invalid, so
// screen readers hear all three and FormSheet can find the first invalid
// field on submit. Placeholders are examples only, never the label.

import { cloneElement, isValidElement, useCallback, useEffect, useId, useRef, type InputHTMLAttributes, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, CircleAlert, Minus, Plus } from 'lucide-react';
import { stepValue, type Option } from './logic';
import '../../i18n/lazy/kit';
import './kit.css';

export interface FieldA11y {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

interface FieldProps {
  label: string;
  helper?: string | null;
  error?: string | null;
  /** An element (gets the a11y props) or a function of them. */
  children: ReactNode | ((a11y: FieldA11y) => ReactNode);
  /** 'span' for a group (chips, stepper) that a <label> cannot point at. */
  labelAs?: 'label' | 'span';
}

export function Field({ label, helper, error, children, labelAs = 'label' }: FieldProps) {
  const id = useId();
  const helpId = id + '-h';
  const errId = id + '-e';
  const describedBy = [error ? errId : null, helper ? helpId : null].filter(Boolean).join(' ') || undefined;
  const a11y: FieldA11y = { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined };
  const control =
    typeof children === 'function'
      ? children(a11y)
      : isValidElement(children)
        ? cloneElement(children as ReactElement<Record<string, unknown>>, { ...a11y })
        : children;
  return (
    <div className="kit-field">
      {labelAs === 'label' ? (
        <label className="kit-label" htmlFor={id}>
          {label}
        </label>
      ) : (
        <span className="kit-label" id={id + '-l'}>
          {label}
        </span>
      )}
      {control}
      {error && (
        <p className="kit-error" id={errId}>
          <CircleAlert size={16} aria-hidden="true" />
          {error}
        </p>
      )}
      {helper && (
        <p className="kit-helper" id={helpId}>
          {helper}
        </p>
      )}
    </div>
  );
}

type TextFieldProps = {
  label: string;
  helper?: string;
  error?: string;
  value: string | number | null | undefined;
  onChange: (value: string) => void;
  onBlur?: () => void;
  multiline?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur'>;

export function TextField({ label, helper, error, value, onChange, onBlur, multiline, type, ...rest }: TextFieldProps) {
  return (
    <Field label={label} helper={helper} error={error}>
      {multiline ? (
        <textarea
          className="kit-input kit-input--multi"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={rest.placeholder}
          rows={3}
        />
      ) : (
        <input className="kit-input" type={type || 'text'} value={value ?? ''} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} {...rest} />
      )}
    </Field>
  );
}

interface SwitchProps {
  label: string;
  helper?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, helper, checked, onChange }: SwitchProps) {
  const id = useId();
  return (
    <label className="kit-switch" htmlFor={id}>
      <span className="kit-switch-text">
        <span>{label}</span>
        {helper && <span className="kit-helper kit-block">{helper}</span>}
      </span>
      <input id={id} type="checkbox" role="switch" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="kit-switch-track rounded-full" aria-hidden="true" />
    </label>
  );
}

interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  helper?: string;
  format?: (n: number) => string;
}

/** Small integers with a known range; a bound reached disables that button and says why. Holding repeats. */
export function Stepper({ label, value, onChange, min = 0, max = 99, step = 1, helper, format = String }: StepperProps) {
  const { t } = useTranslation();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const bump = useCallback(
    (d: number) => {
      const next = stepValue(latest.current, d, min, max).value;
      latest.current = next;
      onChange(next);
    },
    [min, max, onChange],
  );
  const stop = () => {
    clearTimeout(timer.current);
    clearInterval(timer.current);
  };
  const hold = (d: number) => {
    bump(d);
    stop();
    timer.current = setTimeout(() => {
      timer.current = setInterval(() => bump(d), 90);
    }, 400);
  };
  const key = (d: number) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      bump(d);
    }
  };
  const { atMin, atMax } = stepValue(value, 0, min, max);
  const why = atMin ? t('kit.minReached', { n: format(min) }) : atMax ? t('kit.maxReached', { n: format(max) }) : null;
  return (
    <Field label={label} helper={why || helper} labelAs="span">
      {(a) => (
        <div className="kit-step" role="group" aria-labelledby={a.id + '-l'} aria-describedby={a['aria-describedby']}>
          <button type="button" className="kit-ic-btn" aria-label={t('kit.decrease')} disabled={atMin}
            onPointerDown={() => hold(-step)} onPointerUp={stop} onPointerLeave={stop} onKeyDown={key(-step)}>
            <Minus size={20} aria-hidden="true" />
          </button>
          <output className="kit-step-val" aria-live="polite">
            {format(value)}
          </output>
          <button type="button" className="kit-ic-btn" aria-label={t('kit.increase')} disabled={atMax}
            onPointerDown={() => hold(step)} onPointerUp={stop} onPointerLeave={stop} onKeyDown={key(step)}>
            <Plus size={20} aria-hidden="true" />
          </button>
        </div>
      )}
    </Field>
  );
}

type ChipGroupProps<V extends string> = {
  label: string;
  options: Option<V>[];
  error?: string;
  helper?: string;
} & ({ multi: true; value: V[]; onChange: (v: V[]) => void } | { multi?: false; value: V | null | undefined; onChange: (v: V) => void });

/** 2–6 options. Single: pill with a check; multi: square chips (value is an array). Wraps, never scrolls. */
export function ChipGroup<V extends string>(props: ChipGroupProps<V>) {
  const { label, options, error, helper } = props;
  const on = (v: V) => (props.multi ? (props.value ?? []).includes(v) : props.value === v);
  const toggle = (v: V) => {
    if (!props.multi) return props.onChange(v);
    const set = new Set(props.value ?? []);
    if (set.has(v)) set.delete(v);
    else set.add(v);
    return props.onChange(options.map((o) => o.value).filter((x) => set.has(x)));
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    // Arrow keys move along a single-choice group, as radios do.
    if (props.multi || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const rtl = document.documentElement.dir === 'rtl';
    const fwd = e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
    const n = (i + (fwd ? 1 : -1) + options.length) % options.length;
    props.onChange(options[n].value);
    (e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus();
  };
  return (
    <Field label={label} helper={helper} error={error} labelAs="span">
      {(a) => (
        <div
          className={'kit-chips' + (props.multi ? ' kit-chips--multi' : '')}
          role={props.multi ? 'group' : 'radiogroup'}
          aria-labelledby={a.id + '-l'}
          aria-describedby={a['aria-describedby']}
          aria-invalid={a['aria-invalid']}
        >
          {options.map((o, i) => (
            <button
              key={o.value}
              type="button"
              className="kit-chip"
              role={props.multi ? 'checkbox' : 'radio'}
              aria-checked={on(o.value)}
              tabIndex={props.multi || on(o.value) || (props.value == null && i === 0) ? 0 : -1}
              onClick={() => toggle(o.value)}
              onKeyDown={(e) => onKey(e, i)}
            >
              {on(o.value) && <Check size={16} aria-hidden="true" />}
              {o.label}
            </button>
          ))}
        </div>
      )}
    </Field>
  );
}

interface SegmentedProps<V extends string> {
  label: string;
  options: Option<V>[];
  value: V;
  onChange: (v: V) => void;
}

/** 2–3 modes that change the rest of the form. Labels wrap rather than truncate. */
export function Segmented<V extends string>({ label, options, value, onChange }: SegmentedProps<V>) {
  return (
    <Field label={label} labelAs="span">
      {(a) => (
        <div className="kit-seg" role="radiogroup" aria-labelledby={a.id + '-l'}>
          {options.map((o) => (
            <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </Field>
  );
}
