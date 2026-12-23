// ─── v1.3.2 — Portfolio cash card ──────────────────────────────────────────
//
// Surfaces the portfolio's uninvested cash balance (sale proceeds + deposits −
// buys − withdrawals, all in base currency) and lets the user move cash in
// from / out to a liquid account — the mirror of the Savings "Invest" sheet.
// Buys draw this down; if it goes negative the card prompts the user to
// deposit to cover. Self-contained: reads + writes the finance store directly.

import { useMemo, useState } from 'react';
import { PickerField } from './kit/Pickers';
import { RowActions } from './kit/Menu';
import { useConfirm } from './ConfirmDialog';
import { deleteWithUndo, useUndoStore } from '../store/useUndoStore';
import '../i18n/lazy/del'; // del.*
import '../i18n/lazy/forms'; // frm.account
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../i18n/lazy/portfolio'; // fin.pfCash.* (NCC#355, loaded with this card)
import { formatMoney } from '../lib/currencies';
import { formatLocale } from '../utils/formatters';
import { useFinanceStore } from '../store/useFinanceStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { portfolioCashBalance } from '../lib/portfolioCash';
import { removableCashEntries } from '../lib/cashEntryRemoval';
import type { ManualAssetType, PortfolioCashEntry } from '../types/finance';
// v1.18.1 (NCC#144): typed amounts accept a decimal comma.
import { numberInput } from '@/lib/numberInput';

const LIQUID_TYPES: ManualAssetType[] = ['cash', 'savings', 'checking'];

function fmt(amount: number, currency: string): string {
  const body = formatMoney(amount, currency, { locale: formatLocale(), signed: false });
  return amount < 0 ? `−${body}` : body;
}

export default function PortfolioCashCard() {
  const cashEntries = useFinanceStore((s) => s.portfolioCashEntries);
  const manualAssets = useFinanceStore((s) => s.manualAssets);
  const fxRates = useFinanceStore((s) => s.fxRates);
  const deposit = useFinanceStore((s) => s.depositToPortfolio);
  const withdraw = useFinanceStore((s) => s.withdrawFromPortfolio);
  const baseCurrency = useSettingsStore((s) => s.baseCurrency);
  const navigate = useNavigate();
  const { t } = useTranslation();
  // NCC#485: the moves (and leftovers of older builds) can be deleted one by one.
  const lots = useFinanceStore((s) => s.portfolioLots);
  const sales = useFinanceStore((s) => s.stockSales);
  const holdings = useFinanceStore((s) => s.holdings);
  const transactions = useFinanceStore((s) => s.transactions);
  const deleteEntry = useFinanceStore((s) => s.deletePortfolioMove);
  const [showEntries, setShowEntries] = useState(false);
  const confirm = useConfirm();
  const undoHidden = useUndoStore((s) => s.hidden);
  const removable = useMemo(
    () => removableCashEntries(cashEntries, lots, sales, holdings).filter((e) => !undoHidden.has(e.id)),
    [cashEntries, lots, sales, holdings, undoHidden],
  );

  const cash = useMemo(
    () => portfolioCashBalance(cashEntries, baseCurrency, fxRates),
    [cashEntries, baseCurrency, fxRates],
  );

  const liquidAccounts = useMemo(
    () => manualAssets.filter((a) => LIQUID_TYPES.includes(a.accountType) && !a.archivedAt),
    [manualAssets],
  );

  const [mode, setMode] = useState<null | 'deposit' | 'withdraw'>(null);
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const open = (m: 'deposit' | 'withdraw') => {
    setMode(m);
    setAmount('');
    setAccountId(liquidAccounts[0]?.id ?? '');
    setError(null);
  };
  const cancel = () => { setMode(null); setError(null); };

  const submit = async () => {
    const amt = numberInput(amount);
    if (!(amt > 0) || !accountId) return;
    try {
      if (mode === 'deposit') await deposit({ amount: amt, currency: baseCurrency, accountId });
      else await withdraw({ amount: amt, currency: baseCurrency, accountId });
      cancel();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Nothing to show until there's either cash movement or a liquid account to
  // fund from — keeps the Portfolio tab clean for brand-new users.
  if (cashEntries.length === 0 && liquidAccounts.length === 0) return null;

  const negative = cash < -1e-9;

  const entryLabel: Record<PortfolioCashEntry['type'], string> = {
    deposit: t('fin.pfCash.depositBtn'),
    withdrawal: t('fin.pfCash.withdraw'),
    buy: t('fin.pfDetail.buy'),
    sell: t('fin.pfDetail.sell'),
    adjust: t('fin.pfCash.title'),
    dividend: t('fin.pfCash.title'),
  };
  // NCC#526: an entry that takes its transfer with it asks, and so does an old
  // account move, whose delete leaves the account balance as it is.
  const removeEntry = async (e: PortfolioCashEntry, name: string) => {
    const body = e.accountId
      ? t('del.balanceBody')
      : transactions.some((x) => x.id === e.relatedId)
        ? t('del.linkedBody')
        : null;
    if (!body) deleteWithUndo(e.id, name, () => deleteEntry(e.id));
    else if (await confirm({ title: t('del.entryTitle'), message: body, confirmLabel: t('common.delete') })) await deleteEntry(e.id);
  };

  return (
    <div className="card">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[0.625rem] uppercase tracking-[0.15em] text-text-muted">
            {t('fin.pfCash.title')}
          </div>
          <div className={`font-heading font-bold text-xl ${negative ? 'text-danger' : 'text-text'}`}>
            {fmt(cash, baseCurrency)}
          </div>
        </div>
        {mode === null && (
          <div className="flex gap-2">
            <button
              data-add
              onClick={() => open('deposit')}
              className="text-xs px-2.5 py-1 rounded-sm border border-primary text-primary active:bg-primary/10"
            >
              {t('fin.pfCash.deposit')}
            </button>
            <button
              onClick={() => open('withdraw')}
              disabled={cash <= 0}
              className="text-xs px-2.5 py-1 rounded-sm border border-border text-text-muted active:text-text active:border-border disabled:opacity-40"
            >
              {t('fin.pfCash.withdraw')}
            </button>
          </div>
        )}
      </div>

      {negative && mode === null && (
        <div className="text-[0.625rem] text-danger mt-1">
          {t('fin.pfCash.negative')}
        </div>
      )}

      {mode !== null && (
        <div className="mt-3 space-y-2">
          <div className="text-[0.6875rem] uppercase tracking-wider text-text-muted">
            {mode === 'deposit' ? t('fin.pfCash.depositHead') : t('fin.pfCash.withdrawHead')}
          </div>
          <div className="flex items-end gap-2">
            <input
              className="input flex-1"
              placeholder={t('fin.pfCash.amount', { currency: baseCurrency })}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoFocus
            />
            <div className="flex-1 min-w-0">
              <PickerField
                label={t('frm.account')}
                value={accountId}
                onChange={setAccountId}
                options={
                  liquidAccounts.length === 0
                    ? [{ value: '', label: t('fin.pfCash.noAccount') }]
                    : liquidAccounts.map((a) => ({ value: a.id, label: a.name }))
                }
              />
            </div>
          </div>
          {error && <div className="text-[0.6875rem] text-danger">{error}</div>}
          <div className="flex gap-2">
            <button
              className="btn flex-1"
              onClick={submit}
              disabled={!(numberInput(amount) > 0) || !accountId}
            >
              {mode === 'deposit' ? t('fin.pfCash.depositBtn') : t('fin.pfCash.withdraw')}
            </button>
            <button className="btn-ghost flex-1" onClick={cancel}>{t('common.cancel')}</button>
          </div>
          {/* v1.19 (NCC#202): the same move on a schedule. */}
          {mode === 'deposit' && (
            <button
              type="button"
              className="text-[0.6875rem] text-text-muted active:text-text"
              onClick={() => navigate('/finance/recurring?new=cash_deposit')}
            >
              {t('recurring.addRecurring')}
            </button>
          )}
        </div>
      )}

      {removable.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            className="text-[0.6875rem] text-text-muted active:text-text"
            aria-expanded={showEntries}
            onClick={() => setShowEntries((v) => !v)}
          >
            {t('fin.pfCash.history')} ({removable.length})
          </button>
          {showEntries && (
            <ul className="mt-1 max-h-60 overflow-y-auto divide-y divide-border">
              {removable.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                  <span className="min-w-0 truncate text-text-muted">
                    {new Date(e.createdAt).toLocaleDateString(formatLocale())} · {entryLabel[e.type]}
                  </span>
                  <span className="flex items-center gap-2 flex-shrink-0">
                    {fmt(e.amount, e.currency)}
                    <RowActions
                      label={`${new Date(e.createdAt).toLocaleDateString(formatLocale())} · ${entryLabel[e.type]}`}
                      onDelete={() => void removeEntry(e, `${entryLabel[e.type]} ${fmt(e.amount, e.currency)}`)}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
