import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import TemplateChips from '../../components/TemplateChips';
import { FormSheet } from '../../components/kit/Overlay';
import { TextField, Segmented } from '../../components/kit/Fields';
import { PickerField, DateField } from '../../components/kit/Pickers';
import { useFinanceStore } from '../../store/useFinanceStore';
import { useTemplatesStore } from '../../store/useTemplatesStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useShellTier } from '../../lib/useShell';
import type { TransactionType } from '../../types/finance';
// v1.18.1 (NCC#144): typed amounts accept a decimal comma.
import { numberInput } from '@/lib/numberInput';
import { formatCurrency, localDateKey } from '@/utils/formatters';
import '../../i18n/lazy/forms'; // frm.*

/**
 * v1.24 (NCC#425): Add and Edit transaction as one kit form. Full screen on
 * the phone with Cancel and Save in the bottom bar; a side sheet over the
 * Finance page wider up. Picker fields replace the native selects.
 */
export default function TransactionFormSheet({ editId, onClose }: { editId: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const tier = useShellTier();
  const tx = useFinanceStore((s) => (editId ? s.transactions.find((x) => x.id === editId) : undefined));
  const categories = useFinanceStore((s) => s.budgetCategories);
  // Archived accounts stay out of the pickers (limecore#21: useShallow, or a
  // fresh filtered array is a render loop under zustand 5).
  const accounts = useFinanceStore(useShallow((s) => s.manualAssets.filter((a) => !a.archivedAt)));
  const baseCurrency = useSettingsStore((s) => s.baseCurrency);
  const addTransaction = useFinanceStore((s) => s.addTransaction);
  const updateTransaction = useFinanceStore((s) => s.updateTransaction);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);
  const templates = useTemplatesStore((s) => s.transactions);
  const refreshTemplates = useTemplatesStore((s) => s.refresh);

  const initial = useMemo(
    () => ({
      type: (tx?.type ?? 'expense') as TransactionType,
      amount: tx ? String(tx.amount) : '',
      description: tx?.description ?? '',
      categoryId: tx?.categoryId ?? '',
      accountId: tx?.accountId ?? '',
      destinationAccountId: tx?.destinationAccountId ?? '',
      date: tx?.date ?? localDateKey(new Date()),
      notes: tx?.notes ?? '',
    }),
    [tx],
  );
  const [form, setForm] = useState(initial);
  const [seeded, setSeeded] = useState(initial);
  // The transaction can arrive after the sheet opens (cold start on a link).
  if (seeded !== initial && form === seeded) {
    setSeeded(initial);
    setForm(initial);
  }
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const dirty = JSON.stringify(form) !== JSON.stringify(seeded);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    void refreshTemplates();
  }, [refreshTemplates]);

  // A new expense takes the category's default account, else the first one;
  // only while no account is chosen, so it never overrides the user.
  const defaultAccount = (() => {
    if (editId || form.accountId || accounts.length === 0) return '';
    const fromCat = categories.find((c) => c.id === form.categoryId)?.linkedManualAssetId;
    return fromCat && accounts.some((a) => a.id === fromCat) ? fromCat : accounts[0].id;
  })();
  const accountId = form.accountId || defaultAccount;

  const n = numberInput(form.amount);
  const errors = {
    amount: !n || n < 0 ? t('frm.enterAmount') : undefined,
    description: !form.description.trim() ? t('frm.enterDescription') : undefined,
    dest:
      form.type !== 'transfer'
        ? undefined
        : !form.destinationAccountId
          ? t('fin.tx.pickDest')
          : form.destinationAccountId === accountId
            ? t('fin.tx.srcDestDiffer')
            : undefined,
  };
  const shown = (e?: string) => (tried ? e : undefined);

  const submit = async () => {
    setTried(true);
    if (!n || errors.amount || errors.description || errors.dest) return false;
    const payload = {
      amount: n,
      description: form.description.trim(),
      categoryId: form.type === 'expense' ? form.categoryId || undefined : undefined,
      date: form.date,
      type: form.type,
      notes: form.notes.trim() || undefined,
      accountId: accountId || undefined,
      destinationAccountId: form.type === 'transfer' ? form.destinationAccountId || undefined : undefined,
    };
    if (editId) await updateTransaction(editId, payload);
    else await addTransaction(payload);
    onClose();
  };

  const accountOptions = accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }));

  return (
    <FormSheet
      title={editId ? t('fin.tx.editTitle') : t('fin.tx.addTitle')}
      variant={tier === 'phone' ? 'full' : 'side'}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={editId ? t('fin.tx.saveChanges') : t('fin.tx.saveTx')}
      dirty={dirty}
      deleteLabel={editId ? t('fin.ov.deleteTx') : undefined}
      onDelete={
        editId
          ? () => {
              void deleteTransaction(editId);
              onClose();
            }
          : undefined
      }
      deleteConfirm={{ message: t('fin.tx.deleteConfirm') }}
    >
      <div className="flex flex-col gap-4">
        {!editId && templates.length > 0 && (
          <TemplateChips
            templates={templates}
            onPick={(tp) =>
              setForm((f) => ({
                ...f,
                type: tp.type,
                amount: String(tp.amount),
                description: tp.description,
                categoryId: tp.categoryId ?? f.categoryId,
              }))
            }
            label={(tp) => (
              <>
                <span className="truncate max-w-[140px]">{tp.description}</span>
                <span className="opacity-60">·</span>
                <span className="font-medium">
                  {tp.type === 'income' ? '+' : tp.type === 'expense' ? '−' : ''}
                  {formatCurrency(tp.amount, baseCurrency)}
                </span>
              </>
            )}
          />
        )}
        <Segmented
          label={t('fin.tx.type')}
          value={form.type}
          onChange={(v) => set('type', v)}
          options={[
            { value: 'expense', label: t('fin.tx.expense') },
            { value: 'income', label: t('fin.tx.income') },
            { value: 'transfer', label: t('fin.tx.transfer') },
          ]}
        />
        <div className="grid grid-cols-[minmax(7rem,2fr)_3fr] gap-3">
          <TextField
            label={`${t('fin.tx.amount')} (${baseCurrency})`}
            inputMode="decimal"
            value={form.amount}
            onChange={(v) => set('amount', v)}
            error={shown(errors.amount)}
            data-autofocus={editId ? undefined : true}
          />
          <TextField
            label={t('fin.tx.description')}
            value={form.description}
            onChange={(v) => set('description', v)}
            error={shown(errors.description)}
          />
        </div>
        {form.type === 'expense' && (
          <PickerField
            label={t('frm.category')}
            value={form.categoryId}
            onChange={(v) => set('categoryId', v)}
            options={[
              { value: '', label: t('frm.noCategory') },
              ...categories.map((c) => ({ value: c.id, label: `${c.icon ? `${c.icon} ` : ''}${c.name}` })),
            ]}
          />
        )}
        {accounts.length === 0 ? (
          <div className="panel-2 p-3 text-xs text-text-muted">
            {t('fin.tx.noAccounts1')}
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/finance/networth');
              }}
              className="text-primary underline"
            >
              {t('fin.tx.addInNetWorth')}
            </button>
            {t('fin.tx.noAccounts2')}
          </div>
        ) : (
          <PickerField
            label={form.type === 'transfer' ? t('frm.fromAccount') : t('frm.account')}
            value={accountId || null}
            onChange={(v) => set('accountId', v)}
            options={accountOptions}
          />
        )}
        {form.type === 'transfer' && accounts.length >= 2 && (
          <PickerField
            label={t('frm.toAccount')}
            value={form.destinationAccountId || null}
            onChange={(v) => set('destinationAccountId', v)}
            error={shown(errors.dest)}
            options={accountOptions.filter((a) => a.value !== accountId)}
          />
        )}
        <DateField label={t('frm.date')} value={form.date} onChange={(v) => set('date', v)} />
        <TextField label={t('frm.notes')} multiline value={form.notes} onChange={(v) => set('notes', v)} />
        {!editId && (
          <button
            type="button"
            className="kit-btn kit-btn--text self-start"
            onClick={() => {
              onClose();
              navigate('/finance/recurring?new=transaction');
            }}
          >
            {t('recurring.addRecurring')}
          </button>
        )}
        <p className="text-xs text-text-muted">{t('fin.tx.queued')}</p>
      </div>
    </FormSheet>
  );
}
