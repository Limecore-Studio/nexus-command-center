// v1.24 (NCC#362) — Markets › Sectors: how the 11 sectors are doing, US or
// Europe, over 1 day, 1 month or the year to date.
//
// A heat map rather than eleven list rows: eleven rows with sparklines would
// be the longest card on the page on a phone, while a 3-column grid of tiles
// fits in about the height of the Indices card. A tile is the sector and its
// change, tinted by sign and size (the scale widens with the period, so a
// normal day and a normal year read the same strength). Tapping a tile opens
// its line underneath; tapping it again closes it.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SparkLine from './SparkLine';
import { useSectorsStore, defaultSectorRegion } from '../store/useSectorsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import type { SectorKey, SectorPeriod, SectorRegion, SectorRow } from '../lib/sectorPerf';
import { formatLocale } from '../utils/formatters';

const PERIODS: SectorPeriod[] = ['d1', 'm1', 'ytd'];
const REGIONS: SectorRegion[] = ['eu', 'us'];
/** The change that gets the full tint, per period. */
const FULL_TINT: Record<SectorPeriod, number> = { d1: 2, m1: 6, ytd: 20 };

function tint(change: number | null, period: SectorPeriod): React.CSSProperties | undefined {
  if (change == null) return undefined;
  const strength = Math.min(1, Math.abs(change) / FULL_TINT[period]);
  const a = (0.06 + strength * 0.3).toFixed(3);
  return { background: `rgb(var(${change >= 0 ? '--c-success' : '--c-danger'}) / ${a})` };
}

/** "+1.2%" / "−0.4 %" in the user's number format. */
const signed = (n: number) =>
  (n > 0 ? '+' : n < 0 ? '−' : '') +
  new Intl.NumberFormat(formatLocale(), { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
    Math.abs(n) / 100,
  );

export default function SectorsCard() {
  const { t } = useTranslation();
  const baseCurrency = useSettingsStore((s) => s.baseCurrency);
  const [region, setRegion] = useState<SectorRegion>(() => defaultSectorRegion(baseCurrency));
  const [open, setOpen] = useState<SectorKey | null>(null);
  const { rows, loading, period, setPeriod, rememberRegion, load } = useSectorsStore();

  useEffect(() => {
    void load(region);
  }, [region, load]);

  const list = rows[region];
  const busy = loading[region] === true;
  const selected: SectorRow | undefined = list?.find((r) => r.key === open);

  const pickRegion = (r: SectorRegion) => {
    setRegion(r);
    setOpen(null);
    rememberRegion(r);
  };

  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="text-[0.625rem] uppercase tracking-[0.15em] text-text-muted">{t('markets.sectors.title')}</div>
        <div className="flex gap-1" role="group" aria-label={t('markets.sectors.regionAria')}>
          {REGIONS.map((r) => (
            <button
              key={r}
              type="button"
              className={`chip-micro ${region === r ? 'chip-on' : ''}`}
              aria-pressed={region === r}
              onClick={() => pickRegion(r)}
            >
              {t(`markets.sectors.${r}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-1 mb-2" role="group" aria-label={t('markets.sectors.periodAria')}>
        {PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            className={`chip-micro flex-1 justify-center ${period === p ? 'chip-on' : ''}`}
            aria-pressed={period === p}
            onClick={() => setPeriod(p)}
          >
            {t(`markets.sectors.${p}`)}
          </button>
        ))}
      </div>

      {!list && busy && (
        <div className="grid grid-cols-3 gap-1" aria-hidden>
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="h-12 rounded-sm bg-surface2 animate-pulse" />
          ))}
        </div>
      )}

      {list && list.length === 0 && !busy && (
        <div className="text-[0.6875rem] text-text-muted text-center py-3">{t('markets.sectors.empty')}</div>
      )}

      {list && list.length > 0 && (
        <div className="grid grid-cols-3 gap-1">
          {list.map((r) => {
            const change = r.change[period];
            const name = t(`markets.sectors.name.${r.key}`);
            return (
              <button
                key={r.key}
                type="button"
                className={`min-w-0 rounded-sm border px-1.5 py-1.5 text-start transition-colors ${
                  open === r.key ? 'border-text-muted' : 'border-border/60'
                }`}
                style={tint(change, period)}
                aria-expanded={open === r.key}
                aria-label={t('markets.sectors.tileAria', { sector: name, change: change == null ? '—' : signed(change) })}
                onClick={() => setOpen(open === r.key ? null : r.key)}
              >
                <div className="text-[0.625rem] leading-tight text-text-muted line-clamp-2 break-words [hyphens:auto]">{name}</div>
                <div className="font-mono text-xs tabular-nums text-text mt-0.5">{change == null ? '—' : signed(change)}</div>
              </button>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="mt-2 pt-2 border-t border-border/50 flex items-center gap-2">
          <div className="w-28 flex-shrink-0 min-w-0">
            <div className="text-xs font-heading font-semibold truncate">{t(`markets.sectors.name.${selected.key}`)}</div>
            <div className="text-[0.625rem] text-text-muted font-mono">{selected.ticker}</div>
          </div>
          <div className="flex-1 min-w-0 h-6">
            <SparkLine data={selected.spark[period]} height={24} />
          </div>
        </div>
      )}

      <div className="text-[0.5625rem] text-text-muted mt-2">{t(`markets.sectors.source_${region}`)}</div>
    </div>
  );
}
