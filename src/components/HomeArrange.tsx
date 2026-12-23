// v2 (NCC#449) — what editing the home screen adds: the Arrange button, the
// controls on each card, and the panel to add cards back. Loaded only with the
// home screen's arrange feature (strings: i18n/lazy/home).
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Plus, SlidersHorizontal, X } from 'lucide-react';
import { Sheet } from './kit/Overlay';
import { ChipGroup } from './kit/Fields';
import { useFocusNextRow } from './kit/rowFocus';
import './homeArrange.css';
import { type Height, type LayoutItem, type Span, type WidgetId } from '../lib/homeLayout';
import { HEIGHTS_FOR, hiddenWidgets } from '../lib/homeLayoutEdit';
import type { ShellTier } from '../lib/useShell';
import { columnsFor } from '../lib/homeLayout';
import '../i18n/lazy/home';

export function ArrangeToggle({ editing, onToggle }: { editing: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="chip-micro" aria-pressed={editing} onClick={onToggle}>
      {editing ? t('home.done') : t('home.arrange')}
    </button>
  );
}

/** NCC#526 (NCC-6): the bar over a card. It opens the card's own sheet. */
export function WidgetControls({
  id,
  span,
  height,
  tier,
  index,
  total,
  onMove,
  onWidth,
  onHeight,
  onRemove,
}: {
  id: WidgetId;
  span: Span;
  height: Height;
  tier: ShellTier;
  index: number;
  total: number;
  onMove: (delta: number) => void;
  onWidth: (span: Span) => void;
  onHeight: (height: Height) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const card = t(`home.widget.${id}`);
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLButtonElement>(null);
  const removing = useRef(false);
  // Taken off: focus goes to the next card's bar, else to "Add a card".
  useFocusNextRow(bar, removing, '.arr-edit');
  const widths: { value: Span; key: string }[] =
    columnsFor(tier) === 2
      ? [{ value: 1, key: 'home.widthHalf' }, { value: 2, key: 'home.widthFull' }]
      : [{ value: 1, key: 'home.widthNarrow' }, { value: 2, key: 'home.widthWide' }, { value: 3, key: 'home.widthFull' }];
  const heights = HEIGHTS_FOR[id];
  // aria-disabled, so the button keeps its focus at either end.
  const move = (delta: number, at: boolean, label: string, Icon: typeof ArrowUp) => (
    <button type="button" className="arr-row" aria-disabled={at} onClick={() => !at && onMove(delta)}>
      <Icon size={20} aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <>
      <button ref={bar} type="button" className="arr-edit" aria-haspopup="dialog" aria-label={t('home.edit', { card })} onClick={() => setOpen(true)}>
        <span className="truncate">{card}</span>
        <span className="arr-edit-icon">
          <SlidersHorizontal size={20} aria-hidden="true" />
        </span>
      </button>
      {open && (
        <Sheet title={card} onClose={() => setOpen(false)}>
          <div className="flex flex-col gap-4">
            <div>
              {move(-1, index === 0, t('home.moveUp'), ArrowUp)}
              {move(1, index === total - 1, t('home.moveDown'), ArrowDown)}
            </div>
            <ChipGroup
              label={t('home.width')}
              value={String(span)}
              onChange={(v) => onWidth(Number(v) as Span)}
              options={widths.map((w) => ({ value: String(w.value), label: t(w.key) }))}
            />
            {heights.length > 0 && (
              <ChipGroup
                label={t('home.height')}
                value={height}
                onChange={onHeight}
                options={heights.map((h) => ({ value: h, label: t(HEIGHT_KEYS[h]) }))}
              />
            )}
            <button
              type="button"
              className="arr-row"
              onClick={() => {
                removing.current = true;
                setOpen(false);
                onRemove();
              }}
            >
              <X size={20} aria-hidden="true" />
              {t('home.takeOff')}
            </button>
            <p className="text-xs text-text-muted" role="status" aria-live="polite">
              {t('home.position', { card, n: index + 1, total })}
            </p>
          </div>
        </Sheet>
      )}
    </>
  );
}

const HEIGHT_KEYS: Record<Height, string> = { s: 'home.heightSmall', m: 'home.heightMedium', l: 'home.heightLarge' };

export function ArrangePanel({ items, onAdd, onReset }: { items: LayoutItem[]; onAdd: (id: WidgetId) => void; onReset: () => void }) {
  const { t } = useTranslation();
  const hidden = hiddenWidgets(items);
  return (
    <section className="panel p-4 space-y-3 mt-3" aria-label={t('home.addHead')}>
      <p className="text-xs text-text-muted">{t('home.hint')}</p>
      <div>
        <div className="sec mb-2">{t('home.addHead')}</div>
        {hidden.length === 0 ? (
          <div className="text-[0.6875rem] text-text-muted/70 italic">{t('home.nothingToAdd')}</div>
        ) : (
          <div className="kit-chips">
            {hidden.map((id) => (
              <button key={id} type="button" data-add className="kit-chip" onClick={() => onAdd(id)} aria-label={t('home.addNamed', { name: t(`home.widget.${id}`) })}>
                <Plus size={16} aria-hidden="true" />
                {t(`home.widget.${id}`)}
              </button>
            ))}
          </div>
        )}
      </div>
      <button type="button" className="kit-btn kit-btn--text" onClick={onReset}>
        {t('home.reset')}
      </button>
    </section>
  );
}
