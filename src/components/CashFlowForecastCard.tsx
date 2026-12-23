// Cash Flow Forecast card — v1.4. Lives in the Balance segment of the Finance
// tab, between the Savings/What-If entries and the Budget Breakdown. Reads the
// transaction set, detects recurring income/expense patterns, and projects the
// next 30 / 60 days. Pure derivation — no store of its own, no persistence.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import '../i18n/lazy/ui'; // ui.cff.* (NCC#373)
import { useFinanceStore } from '../store/useFinanceStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useRecurringStore } from '../store/useRecurringStore';
import { detectRecurring, projectCashFlow } from '../lib/cashFlowForecast';
import { formatShortDate, formatLocale } from '../utils/formatters';

export default function CashFlowForecastCard() {
  const { t } = useTranslation();
  const transactions = useFinanceStore((s) => s.transactions);
  const budgetCategories = useFinanceStore((s) => s.budgetCategories);
  const baseCurrency = useSettingsStore((s) => s.baseCurrency);
  // v1.19 (NCC#202): explicit rules forecast exactly; see projectCashFlow.
  const rules = useRecurringStore((s) => s.rules);

  const [forecastDays, setForecastDays] = useState<30 | 60>(30);
  const [expanded, setExpanded] = useState(false);

  const projection = useMemo(() => {
    const names = new Map(
      budgetCategories.map((c) => [c.id, `${c.icon ? c.icon + ' ' : ''}${c.name}`]),
    );
    const recurring = detectRecurring(transactions, baseCurrency, names);
    return projectCashFlow(recurring, forecastDays, baseCurrency, undefined, rules);
  }, [transactions, budgetCategories, baseCurrency, forecastDays, rules]);

  const money = useMemo(
    () =>
      new Intl.NumberFormat(formatLocale(), {
        style: 'currency',
        currency: baseCurrency,
        maximumFractionDigits: 0,
      }),
    [baseCurrency],
  );

  const enough = projection.recurringItems.length >= 2;
  const net = projection.netCashFlow;

  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="font-heading font-semibold text-sm min-w-0">{t('ui.cff.title')}</span>
        {/* 30 / 60d toggle — local only, no persistence. Mirrors the segmented
            pill language used by the Finance tab spine. */}
        <div className="panel-2 p-0.5 flex text-[0.625rem] font-heading font-semibold uppercase tracking-wider">
          {([30, 60] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setForecastDays(d)}
              className={`px-2.5 py-1 rounded-sm transition-colors duration-200 ${
                forecastDays === d ? 'bg-surface2 text-text shadow-[inset_0_-2px_0_var(--signal)]' : 'text-text-muted'
              }`}
            >
              {days(d)}
            </button>
          ))}
        </div>
      </div>

      {!enough ? (
        <div className="text-xs text-text-muted text-center py-4">
          {t('ui.cff.notEnough')}
          <div className="text-[0.625rem] mt-1">
            {t('ui.cff.notEnoughHint')}
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-text-muted flex items-center gap-1.5">
                <span className="text-success" aria-hidden>↑</span> {t('ui.cff.income')}
              </span>
              <span className="text-sm font-heading font-semibold text-success">
                +{money.format(projection.projectedIncome)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-text-muted flex items-center gap-1.5">
                <span className="text-danger" aria-hidden>↓</span> {t('ui.cff.expenses')}
              </span>
              <span className="text-sm font-heading font-semibold text-text">
                −{money.format(projection.projectedExpenses)}
              </span>
            </div>
          </div>

          <div className="h-px bg-border/50 my-3" />

          <div className="flex items-center justify-between">
            <span className="text-[0.625rem] uppercase tracking-[0.15em] text-text-muted">
              {t('ui.cff.net', { period: days(forecastDays) })}
            </span>
            <span
              className={`font-heading font-bold text-lg ${net >= 0 ? 'text-success' : 'text-danger'}`}
            >
              {net >= 0 ? '+' : '−'}
              {money.format(Math.abs(net))}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="w-full flex items-center justify-between mt-3 text-[0.6875rem] text-text-muted active:text-text"
          >
            <span>{t('ui.cff.items', { count: projection.recurringItems.length })}</span>
            <span className="text-[0.625rem] uppercase tracking-wider">{expanded ? '▲' : '▼'}</span>
          </button>

          {expanded && (
            <div className="mt-2 space-y-1.5">
              {projection.recurringItems.map((r) => (
                <div
                  key={r.key}
                  className="flex items-center gap-2 py-1 border-b border-border/30 last:border-0"
                >
                  <span
                    className={`text-xs ${r.type === 'income' ? 'text-success' : 'text-text-muted'}`}
                    aria-hidden
                  >
                    {r.type === 'income' ? '↑' : '↓'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div dir="auto" className="user-text text-xs truncate">{r.label}</div>
                    <div className="text-[0.625rem] text-text-muted">
                      {r.rule ? ruleCadenceLabel(t, r.rule) : cadenceLabel(t, r.intervalDays)} · {t('ui.cff.next', { date: formatShortDate(r.nextExpected) })}
                      {r.confidence === 'medium' && ` · ${t('ui.cff.lowConf')}`}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-heading whitespace-nowrap ${
                      r.type === 'income' ? 'text-success' : 'text-text-muted'
                    }`}
                  >
                    {r.type === 'income' ? '+' : '−'}
                    {money.format(r.estimatedAmount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const unitFmt = (n: number, unit: 'day' | 'week' | 'month') =>
  new Intl.NumberFormat(formatLocale(), { style: 'unit', unit, unitDisplay: 'long' }).format(n);
const days = (n: number) =>
  new Intl.NumberFormat(formatLocale(), { style: 'unit', unit: 'day', unitDisplay: 'narrow' }).format(n);

// v1.19 (NCC#202): an explicit rule's own cadence. NCC#373: in the app
// language ("Weekly", "Every 2 weeks"), it was English.
function ruleCadenceLabel(t: TFunction, c: { every: number; unit: 'day' | 'week' | 'month' }): string {
  if (c.every === 1) return t(c.unit === 'day' ? 'ui.cff.daily' : c.unit === 'week' ? 'ui.cff.weekly' : 'ui.cff.monthly');
  return t('ui.cff.every', { period: unitFmt(c.every, c.unit) });
}

function cadenceLabel(t: TFunction, intervalDays: 7 | 14 | 30): string {
  if (intervalDays === 7) return t('ui.cff.weekly');
  if (intervalDays === 14) return t('ui.cff.every', { period: unitFmt(2, 'week') });
  return t('ui.cff.monthly');
}
