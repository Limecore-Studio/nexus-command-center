// v2 polish (NCC#526, NCC-3) — Add holding and Edit holding, on the kit's form
// sheet: every field named, the number fields wide enough to read. What it
// writes is lib/holdingForm.ts.

import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import TypeGrid from '../../components/TypeGrid';
import { Field, TextField } from '../../components/kit/Fields';
import { FormSheet } from '../../components/kit/Overlay';
import { DateField, PickerField } from '../../components/kit/Pickers';
import { useShellTier } from '../../lib/useShell';
import { useFinanceStore } from '../../store/useFinanceStore';
import { showNotice } from '../../store/useUndoStore';
import { currencyOptions } from '../../lib/currencies';
import { checkHolding, type HoldingFields } from '../../lib/holdingForm';
import { formatLocale, localDateKey } from '../../utils/formatters';
import type { AssetType, BondTerms, PortfolioHolding } from '../../types/finance';
import { isManuallyPriced } from '../../types/finance';
import '../../i18n/lazy/forms'; // frm.currency, frm.date
import '../../i18n/lazy/holdingForm'; // holdingForm.*

const TYPES: AssetType[] = ['stock', 'etf', 'crypto', 'bond', 'custom'];

// The first field: prices are looked up with what is typed here, so it says
// what that is for each type.
const FIRST: Record<AssetType, { label: string; placeholder?: string; help: string }> = {
  stock: { label: 'holdingForm.ticker', placeholder: 'AAPL', help: 'holdingForm.helpStock' },
  etf: { label: 'holdingForm.ticker', placeholder: 'CNDX.L', help: 'holdingForm.helpEtf' },
  crypto: { label: 'holdingForm.cgId', placeholder: 'bitcoin', help: 'holdingForm.helpCrypto' },
  bond: { label: 'holdingForm.shortLabel', placeholder: 'DE-2034', help: 'bonds.bondHint' },
  custom: { label: 'holdingForm.shortLabel', help: 'bonds.customHint' },
};

function fieldsOf(h: PortfolioHolding | null): HoldingFields {
  return {
    assetType: h?.assetType ?? 'stock',
    ticker: h?.ticker ?? '',
    name: h?.name ?? '',
    sectorOverride: h?.sectorOverride ?? '',
    faceValue: h?.bond ? String(h.bond.faceValue) : '100',
    bondCurrency: h?.bond?.currency ?? 'EUR',
    couponRate: h?.bond ? String(h.bond.couponRate) : '',
    couponFreq: h?.bond?.couponFrequency ?? 1,
    maturity: h?.bond?.maturity ?? '',
    isin: h?.bond?.isin ?? '',
    manualPrice: h?.manualPrice != null ? String(h.manualPrice) : '',
    manualCurrency: h?.manualPriceCurrency ?? h?.bond?.currency ?? 'EUR',
    firstQty: '',
    firstPrice: '',
    firstCurrency: 'EUR',
    firstDate: localDateKey(new Date()),
  };
}

export default function HoldingForm({ initial, onClose }: { initial: PortfolioHolding | null; onClose: () => void }) {
  const { t } = useTranslation();
  const tier = useShellTier();
  const addHolding = useFinanceStore((s) => s.addHolding);
  const updateHolding = useFinanceStore((s) => s.updateHolding);
  const addLot = useFinanceStore((s) => s.addLot);
  const refreshPortfolio = useFinanceStore((s) => s.refreshPortfolio);
  const currencies = currencyOptions(formatLocale()).map((c) => ({ value: c.code, label: c.label }));

  const [start] = useState(() => fieldsOf(initial));
  const [form, setForm] = useState(start);
  const set = <K extends keyof HoldingFields>(k: K, v: HoldingFields[K]) => setForm((f) => ({ ...f, [k]: v }));
  const { assetType } = form;
  const first = FIRST[assetType];

  const [tried, setTried] = useState(false);
  const check = tried ? checkHolding(form, initial) : null;
  const shown = (key: 'name' | 'face' | 'coupon' | 'maturity' | 'manualPrice' | 'qty' | 'price') =>
    check?.errors[key] ? t(check.errors[key]) : undefined;

  const saving = useRef(false);
  const submit = async () => {
    setTried(true);
    const c = checkHolding(form, initial);
    if (!c.ok) return false;
    if (saving.current) return;
    saving.current = true;
    try {
      if (initial) {
        // Basic details only. Quantity and cost come from the purchases and
        // aren't editable here.
        await updateHolding(initial.id, c.holding);
      } else {
        const holdingId = await addHolding({
          ...c.holding,
          quantity: c.lot.quantity, // initial value; lot creation will overwrite via recompute
        });
        await addLot({ holdingId, ...c.lot });
        showNotice(t('holdingForm.added'));
      }
    } finally {
      saving.current = false;
    }
    onClose();
    await refreshPortfolio();
    // v1.19 (NCC#204): a bond's coupons (and a past maturity) are written by
    // the recurring engine; run it now so they show without a restart.
    if (assetType === 'bond') {
      void import('../../store/useRecurringStore').then((m) => m.useRecurringStore.getState().materialize());
    }
  };

  return (
    <FormSheet
      title={initial ? t('holdingForm.editTitle') : t('holdingForm.addTitle')}
      variant={tier === 'phone' ? 'full' : 'side'}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={initial ? t('common.save') : t('common.add')}
      dirty={JSON.stringify(form) !== JSON.stringify(start)}
    >
      <div className="flex flex-col gap-4">
        <TypeGrid
          short
          label={t('holdingForm.type')}
          value={assetType}
          onChange={(ty) =>
            setForm((f) => ({ ...f, assetType: ty, firstPrice: ty === 'bond' && !initial ? f.firstPrice || f.faceValue : f.firstPrice }))
          }
          options={TYPES.map((ty) => ({ value: ty, label: t(`fin.assetClass.${ty}`) }))}
        />
        <TextField
          label={t(first.label)}
          placeholder={first.placeholder}
          helper={t(first.help)}
          required
          value={form.ticker}
          onChange={(v) => set('ticker', v)}
          error={check?.errors.ticker || undefined}
          data-autofocus={initial ? undefined : true}
        />
        <TextField
          label={t('fin.mh.displayName')}
          required
          value={form.name}
          onChange={(v) => set('name', v)}
          error={shown('name')}
        />
        <TextField
          label={t('holdingForm.sector')}
          placeholder={t('holdingForm.sectorPh')}
          value={form.sectorOverride}
          onChange={(v) => set('sectorOverride', v)}
        />

        {/* v1.19 (NCC#204): a bond's terms. */}
        {assetType === 'bond' && (
          <div className="panel-2 p-2.5 flex flex-col gap-3">
            <div className="sec">{t('bonds.terms')}</div>
            <TextField label={t('bonds.faceValue')} inputMode="decimal" value={form.faceValue} onChange={(v) => set('faceValue', v)} error={shown('face')} />
            <PickerField
              label={t('bonds.currency')}
              value={form.bondCurrency}
              onChange={(v) => setForm((f) => ({ ...f, bondCurrency: v, firstCurrency: v, manualCurrency: v }))}
              options={currencies}
            />
            <TextField label={t('bonds.couponRate')} inputMode="decimal" placeholder="0" value={form.couponRate} onChange={(v) => set('couponRate', v)} error={shown('coupon')} />
            <PickerField
              label={t('bonds.frequency')}
              value={String(form.couponFreq)}
              onChange={(v) => set('couponFreq', Number(v) as BondTerms['couponFrequency'])}
              options={([1, 2, 4] as const).map((n) => ({ value: String(n), label: t(`bonds.freq_${n}`) }))}
            />
            {/* The platform's own date picker: a maturity is years away. */}
            <Field label={t('bonds.maturity')} error={shown('maturity')}>
              <input className="kit-input" type="date" value={form.maturity} onChange={(e) => set('maturity', e.target.value)} />
            </Field>
            <TextField label={t('bonds.isinOptional')} maxLength={12} value={form.isin} onChange={(v) => set('isin', v.toUpperCase())} />
            <p className="kit-helper">{t('bonds.bookHint')}</p>
          </div>
        )}

        {/* v1.19 (NCC#204): the price the user enters. Required for a
            custom holding; for a bond it replaces the book value. */}
        {isManuallyPriced(assetType) && (
          <>
            <TextField
              label={assetType === 'bond' ? t('bonds.marketPriceOptional') : t('bonds.pricePerUnit')}
              inputMode="decimal"
              value={form.manualPrice}
              onChange={(v) => set('manualPrice', v)}
              error={shown('manualPrice')}
            />
            <PickerField label={t('frm.currency')} value={form.manualCurrency} onChange={(v) => set('manualCurrency', v)} options={currencies} />
            {assetType === 'bond' && form.manualPrice.trim() !== '' && (
              <button type="button" className="kit-btn kit-btn--text self-start" onClick={() => set('manualPrice', '')}>
                {t('bonds.useBookValue')}
              </button>
            )}
          </>
        )}

        {!initial && (
          <>
            <div className="sec">{t('fin.mh.firstPurchase')}</div>
            <div className="grid grid-cols-2 gap-3 items-start">
              <TextField label={t('fin.mh.quantity')} inputMode="decimal" value={form.firstQty} onChange={(v) => set('firstQty', v)} error={shown('qty')} />
              <TextField label={t('fin.mh.pricePerUnit')} inputMode="decimal" value={form.firstPrice} onChange={(v) => set('firstPrice', v)} error={shown('price')} />
            </div>
            <PickerField label={t('frm.currency')} value={form.firstCurrency} onChange={(v) => set('firstCurrency', v)} options={currencies} />
            <DateField
              label={t('frm.date')}
              value={form.firstDate}
              onChange={(v) => set('firstDate', v)}
              onClear={() => set('firstDate', '')}
              clearLabel={t('holdingForm.clearDate')}
            />
          </>
        )}
      </div>
    </FormSheet>
  );
}
