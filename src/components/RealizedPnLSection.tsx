// ─── v1.3.1 (BUG-23) Realized P&L + Closed positions ──────────────────────
//
// Self-contained Portfolio section that surfaces the stock-sales side of the
// ledger: cumulative realized gain/loss (tap to expand the per-sale history)
// and a collapsible list of positions the user has fully sold out of. Reads
// straight from useFinanceStore; renders nothing until the first sale exists.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '../lib/currencies';
import { formatLocale, formatShortDate } from '../utils/formatters';
import '../i18n/lazy/portfolio'; // fin.pfReal.* (NCC#373, loaded with this section)
import { useFinanceStore } from '../store/useFinanceStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { convertSync } from '../api/fxRates';
import { lotRemaining } from '../lib/stockSaleFifo';


/** Absolute-value money formatter — callers prefix the sign so the colour and
 *  the +/− glyph stay in lockstep. */
function fmt(amount: number, currency: string): string {
  return formatMoney(amount, currency, { locale: formatLocale(), signed: false });
}

export default function RealizedPnLSection() {
  const { t } = useTranslation();
  const stockSales = useFinanceStore((s) => s.stockSales);
  const holdings = useFinanceStore((s) => s.holdings);
  const portfolioLots = useFinanceStore((s) => s.portfolioLots);
  const fxRates = useFinanceStore((s) => s.fxRates);
  const baseCurrency = useSettingsStore((s) => s.baseCurrency);

  const [showHistory, setShowHistory] = useState(false);
  const [showClosed, setShowClosed] = useState(false);

  // Cumulative realized P/L in base currency (best-effort — sales in a
  // currency we can't convert yet are skipped and flagged as partial).
  const realized = useMemo(() => {
    let totalBase = 0;
    let partial = false;
    for (const s of stockSales) {
      const conv = convertSync(s.realizedGainLoss, s.currency, baseCurrency, fxRates);
      if (conv == null) { partial = true; continue; }
      totalBase += conv;
    }
    return { totalBase, partial };
  }, [stockSales, fxRates, baseCurrency]);

  // Closed positions — holdings whose net remaining shares hit zero AND that
  // have at least one recorded sale (separates "sold out" from "never owned").
  const closed = useMemo(() => {
    const salesByHolding = new Map<string, typeof stockSales>();
    for (const s of stockSales) {
      if (!s.holdingId) continue;
      const arr = salesByHolding.get(s.holdingId) ?? [];
      arr.push(s);
      salesByHolding.set(s.holdingId, arr);
    }
    const out: Array<{
      id: string; ticker: string; invested: number; proceeds: number; gl: number;
    }> = [];
    for (const h of holdings) {
      const hSales = salesByHolding.get(h.id);
      if (!hSales || hSales.length === 0) continue;
      const hLots = portfolioLots.filter((l) => l.holdingId === h.id);
      const remaining = hLots.reduce((a, l) => a + lotRemaining(l), 0);
      if (remaining > 1e-9) continue; // still an open position
      let invested = 0;
      let proceeds = 0;
      let gl = 0;
      for (const l of hLots) {
        const conv = convertSync(l.quantity * l.costPerUnit, l.costCurrency, baseCurrency, fxRates);
        if (conv != null) invested += conv;
      }
      for (const s of hSales) {
        const pConv = convertSync(s.salePricePerShare * s.sharesSold, s.currency, baseCurrency, fxRates);
        const gConv = convertSync(s.realizedGainLoss, s.currency, baseCurrency, fxRates);
        if (pConv != null) proceeds += pConv;
        if (gConv != null) gl += gConv;
      }
      out.push({ id: h.id, ticker: h.ticker.toUpperCase(), invested, proceeds, gl });
    }
    return out;
  }, [holdings, stockSales, portfolioLots, fxRates, baseCurrency]);

  if (stockSales.length === 0) return null;

  const sortedSales = [...stockSales].sort((a, b) => (b.soldAt || '').localeCompare(a.soldAt || ''));

  return (
    <>
      {/* Realized P&L — tap to expand the per-sale history */}
      <button
        onClick={() => setShowHistory((v) => !v)}
        className="card text-start w-full active:bg-surface2/40"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[0.625rem] uppercase tracking-[0.15em] text-text-muted">
              {t('fin.pfReal.title')}
            </div>
            <div className={`font-heading font-bold text-xl ${realized.totalBase >= 0 ? 'text-success' : 'text-danger'}`}>
              {realized.totalBase >= 0 ? '+' : '−'}{fmt(Math.abs(realized.totalBase), baseCurrency)}
            </div>
          </div>
          <span className="text-[0.625rem] uppercase tracking-wider text-text-muted flex-shrink-0">
            {t('fin.pfReal.sales', { count: stockSales.length })} {showHistory ? '▲' : '▼'}
          </span>
        </div>
        {realized.partial && (
          <div className="text-[0.625rem] text-text-muted mt-1">
            {t('fin.pfReal.partial')}
          </div>
        )}
      </button>

      {showHistory && (
        <div className="card">
          <div className="font-heading font-semibold text-sm mb-2">{t('fin.pfReal.history')}</div>
          {sortedSales.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between gap-2 py-1.5 border-b border-border/40 last:border-0 text-xs"
            >
              <div className="min-w-0">
                <div className="font-medium">{s.ticker.toUpperCase()}</div>
                <div className="text-[0.625rem] text-text-muted">
                  {s.soldAt ? formatShortDate(s.soldAt) : ''} · {s.sharesSold.toLocaleString(formatLocale())} × {fmt(s.salePricePerShare, s.currency)}
                </div>
              </div>
              <div className={`text-end whitespace-nowrap ${s.realizedGainLoss >= 0 ? 'text-success' : 'text-danger'}`}>
                {s.realizedGainLoss >= 0 ? '+' : '−'}{fmt(Math.abs(s.realizedGainLoss), s.currency)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Closed positions — muted, collapsible */}
      {closed.length > 0 && (
        <div className="card" style={{ opacity: 0.85 }}>
          <button
            onClick={() => setShowClosed((v) => !v)}
            className="flex items-center justify-between gap-2 w-full text-start"
          >
            <span className="font-heading font-semibold text-sm min-w-0">{t('fin.pfReal.closed')}</span>
            <span className="text-[0.625rem] uppercase tracking-wider text-text-muted flex-shrink-0">
              {t('fin.pfReal.closedCount', { count: closed.length })} {showClosed ? '▲' : '▼'}
            </span>
          </button>
          {showClosed && (
            <div className="mt-2">
              {closed.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 py-1.5 border-t border-border/40 first:border-t-0 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium">{c.ticker}</div>
                    <div className="text-[0.625rem] text-text-muted">
                      {t('fin.pfReal.investedProceeds', { invested: fmt(c.invested, baseCurrency), proceeds: fmt(c.proceeds, baseCurrency) })}
                    </div>
                  </div>
                  <div className={`text-end whitespace-nowrap ${c.gl >= 0 ? 'text-success' : 'text-danger'}`}>
                    {c.gl >= 0 ? '+' : '−'}{fmt(Math.abs(c.gl), baseCurrency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
