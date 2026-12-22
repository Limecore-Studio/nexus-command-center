// v2 (NCC#449) — what editing the home screen adds: the Arrange button, the
// controls on each card, and the panel to add cards back. Loaded only with the
// home screen's arrange feature (strings: i18n/lazy/home).
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Columns2, Plus, X } from 'lucide-react';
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

const btn = 'inline-flex items-center justify-center w-8 h-8 rounded-sm text-text-muted hover:text-text disabled:opacity-30';

export function WidgetControls({
  id,
  span,
  height,
  tier,
  first,
  last,
  onMove,
  onResize,
  onHeight,
  onRemove,
}: {
  id: WidgetId;
  span: Span;
  height: Height;
  tier: ShellTier;
  first: boolean;
  last: boolean;
  onMove: (delta: number) => void;
  onResize: () => void;
  onHeight: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const name = t(`home.widget.${id}`);
  return (
    // Never wider than the card: on a half-width card the buttons wrap.
    <div className="absolute top-1 end-1 z-10 max-w-[calc(100%-0.5rem)] flex flex-wrap items-center justify-end gap-0.5 rounded-sm border border-border bg-surface/95 p-0.5">
      <button type="button" className={btn} disabled={first} aria-label={t('home.moveEarlier', { name })} onClick={() => onMove(-1)}>
        <ArrowLeft size={16} className="rtl-mirror" aria-hidden="true" />
      </button>
      <button type="button" className={btn} disabled={last} aria-label={t('home.moveLater', { name })} onClick={() => onMove(1)}>
        <ArrowRight size={16} className="rtl-mirror" aria-hidden="true" />
      </button>
      {columnsFor(tier) > 1 && (
        <button type="button" className={btn} aria-label={t('home.size', { name, size: t(`home.size${span === columnsFor(tier) ? 3 : span}`) })} onClick={onResize}>
          <Columns2 size={16} aria-hidden="true" />
        </button>
      )}
      {HEIGHTS_FOR[id].length > 0 && (
        <button type="button" className={`${btn} text-xs font-semibold`} aria-label={t('home.height', { name, size: t(`home.height${height.toUpperCase()}`) })} onClick={onHeight}>
          <span aria-hidden="true">{height.toUpperCase()}</span>
        </button>
      )}
      <button type="button" className={btn} aria-label={t('home.remove', { name })} onClick={onRemove}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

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
          <div className="flex flex-wrap gap-2">
            {hidden.map((id) => (
              <button key={id} type="button" className="chip-micro inline-flex items-center gap-1" onClick={() => onAdd(id)} aria-label={t('home.addNamed', { name: t(`home.widget.${id}`) })}>
                <Plus size={12} aria-hidden="true" />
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
