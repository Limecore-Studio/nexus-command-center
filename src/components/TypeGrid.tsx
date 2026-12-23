// v2 polish (NCC#526) — the even grid with a thin line under the chosen one,
// for a goal's type and a holding's type. Today's look, as a real radio group:
// one Tab stop, and the arrow keys move the choice.

import type { KeyboardEvent, ReactNode } from 'react';
import { Field } from './kit/Fields';
import './typeGrid.css';

interface Props<V extends string> {
  label: string;
  options: { value: V; label: string; icon?: ReactNode }[];
  value: V;
  onChange: (v: V) => void;
  /** Short words (holding types): narrower cells, centred. */
  short?: boolean;
}

export default function TypeGrid<V extends string>({ label, options, value, onChange, short }: Props<V>) {
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const rtl = document.documentElement.dir === 'rtl';
    const forward = e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
    const next = (i + (forward ? 1 : -1) + options.length) % options.length;
    onChange(options[next].value);
    (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <Field label={label} labelAs="span">
      {(a) => (
        <div className={'type-grid' + (short ? ' type-grid--short' : '')} role="radiogroup" aria-labelledby={a.id + '-l'}>
          {options.map((o, i) => (
            <button
              key={o.value}
              type="button"
              className="type-opt"
              role="radio"
              aria-checked={value === o.value}
              tabIndex={value === o.value ? 0 : -1}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => onKey(e, i)}
            >
              {o.icon}
              <span>{o.label}</span>
            </button>
          ))}
        </div>
      )}
    </Field>
  );
}
