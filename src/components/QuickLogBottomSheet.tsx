import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { haptic } from '../lib/haptic';
import { Sheet } from './kit/Overlay';
import { TextField, ChipGroup } from './kit/Fields';
import { PickerField, DateField, TimeField } from './kit/Pickers';
import { joinDue } from '../lib/taskDue';
import { priorityOptions } from '../lib/priority';
import '../i18n/lazy/forms'; // frm.* (loaded with this sheet)
import TemplateChips from './TemplateChips';
import { useFinanceStore } from '../store/useFinanceStore';
import { useTaskStore } from '../store/useTaskStore';
import { useTemplatesStore } from '../store/useTemplatesStore';
import { useWorkQualityStore, todayKey } from '../store/useWorkQualityStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { formatCurrency, localDateKey } from '../utils/formatters';
import Glyph from './Glyph';
// v1.18.1 (NCC#144): typed amounts accept a decimal comma.
import { numberInput } from '@/lib/numberInput';

// v1.5.2 — Quick Log is NCC-native only. Grade (StudyDesk), study Session
// (StudyDesk) and workout Set (LimeLog) were removed: cramming stripped-down
// versions of another app's logger here bloated the sheet and diverged from
// those apps' real forms. Log grades/sessions/sets in StudyDesk / LimeLog.
type QuickTab = 'expense' | 'work' | 'task';

interface QuickLogBottomSheetProps {
  open: boolean;
  onClose: () => void;
  /** NCC#424: the tab to show each time the sheet opens (Task from Tasks). */
  initialTab?: QuickTab;
}

// `icon` is a Glyph name; it used to be an emoji baked into the label string,
// which meant the glyph could never take the label's colour.
// v1.22 (NCC#288): `label` is an i18n key.
const tabs: { key: QuickTab; label: string; icon: string }[] = [
  { key: 'expense', label: 'fin.tx.expense', icon: 'expense' },
  { key: 'work', label: 'domains.work', icon: 'work' },
  { key: 'task', label: 'ql.task', icon: 'tasks' },
];

export default function QuickLogBottomSheet({ open, onClose, initialTab = 'expense' }: QuickLogBottomSheetProps) {
  const { t: tr } = useTranslation();
  const [tab, setTab] = useState<QuickTab>(initialTab);
  // The sheet stays mounted between opens, so each open picks the tab again
  // (set during render on the closed → open edge, React's pattern for state
  // that follows a prop).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setTab(initialTab);
  }
  const refreshTemplates = useTemplatesStore((s) => s.refresh);

  // Refresh on each open so chips reflect anything logged since the last
  // FAB open — the sheet stays mounted, so a one-shot mount effect would
  // not catch subsequent opens.
  useEffect(() => {
    if (open) void refreshTemplates();
  }, [open, refreshTemplates]);

  return (
    // v1.24 (NCC#425): the kit sheet (B2). It hides the tab bar while open,
    // traps focus and gives it back; tabs are icon + word chips.
    <Sheet open={open} onClose={onClose} title={tr('ql.title')}>
      <div className="kit-chips" role="tablist" aria-label={tr('frm.taskTabs')}>
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className="kit-chip inline-flex items-center gap-1.5"
          >
            <Glyph name={t.icon} size={14} />{tr(t.label)}
          </button>
        ))}
      </div>
      {tab === 'expense' && <QuickExpense onDone={onClose} />}
      {tab === 'work' && <QuickWork onDone={onClose} />}
      {tab === 'task' && <QuickTask onDone={onClose} />}
    </Sheet>
  );
}

function QuickExpense({ onDone }: { onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  // v1.3.1 BUG-13 — Quick Log is now Account-aware. The v1.2 Account refactor
  // requires every expense/income transaction to carry an accountId so the
  // derived balance computation in lib/accountBalance.ts has a source.
  // Quick Log was missed in that refactor and was silently writing accountId
  // undefined, so QuickLog transactions never appeared in any account's
  // running balance. Picker is required (disabled submit until set) to match
  // the AddTransaction posture — no silent defaulting.
  const { t } = useTranslation();
  const navigate = useNavigate();
  const categories = useFinanceStore((s) => s.budgetCategories);
  const accounts = useFinanceStore((s) => s.manualAssets);
  // v1.22 (NCC#289): the only account is the account; nothing to choose.
  const [accountId, setAccountId] = useState<string>(() => (accounts.length === 1 ? accounts[0].id : ''));
  const baseCurrency = useSettingsStore((s) => s.baseCurrency);
  const addTransaction = useFinanceStore((s) => s.addTransaction);
  // Only expense-type templates show on this tab (the tab is hard-coded
  // expense). Filtering here is cheaper than maintaining a separate cache.
  // useShallow is required, not an optimisation: zustand 5 compares selector
  // results with Object.is, a fresh filtered array never matches, and since
  // this sheet is mounted in AppShell even while closed, that render loop
  // took down every screen (limecore#21).
  const templates = useTemplatesStore(
    useShallow((s) => s.transactions.filter((t) => t.type === 'expense')),
  );

  // When the user picks a category that has a pre-selected account (the
  // BudgetCategory.linkedManualAssetId hint — actually defaultAccountId
  // per the v1.2 follow-up rename comment), pre-fill the Account picker
  // unless the user has already chosen one explicitly. Same UX contract
  // as the full AddTransaction screen.
  useEffect(() => {
    if (accountId) return;
    const cat = categories.find((c) => c.id === categoryId);
    // HYG-4: A default the user can override cannot be derived: derived, it would
    // re-apply on every render and silently undo their choice. The `if
    // (accountId) return;` guard is what makes it fire once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cat?.linkedManualAssetId) setAccountId(cat.linkedManualAssetId);
  }, [categoryId, categories, accountId]);

  // v1.24 (NCC#425): Save is never dimmed; a missing field says so.
  const [tried, setTried] = useState(false);
  const n = numberInput(amount);
  // Reject negative amounts too: a negative expense inverts the account
  // balance and budget math downstream (renders as a red expense that ADDS
  // to the balance). Quick Log has no visible amount-sign control.
  const errors = {
    amount: !n || n < 0 ? t('frm.enterAmount') : undefined,
    desc: !desc.trim() ? t('frm.enterDescription') : undefined,
    account: accounts.length > 0 && !accountId ? t('frm.chooseAccount') : undefined,
  };
  const submit = async () => {
    setTried(true);
    if (!n || errors.amount || errors.desc || !accountId) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[role=dialog] [aria-invalid="true"]')?.focus());
      return;
    }
    haptic.light(); // v1.22 (limecore#130)
    await addTransaction({
      amount: n,
      description: desc.trim(),
      categoryId: categoryId || undefined,
      accountId,
      // Local calendar day, not UTC. QuickExpense exposes no date field, so a
      // toISOString() slice would silently file a late-night entry under
      // yesterday (fi-FI is UTC+2/+3).
      date: localDateKey(new Date()),
      type: 'expense',
    });
    onDone();
  };

  return (
    <div className="flex flex-col gap-4">
      {templates.length > 0 && (
        <TemplateChips
          templates={templates}
          onPick={(t) => {
            setAmount(String(t.amount));
            setDesc(t.description);
            if (t.categoryId) setCategoryId(t.categoryId);
            // TransactionTemplate doesn't carry accountId (detection groups
            // across whichever account each occurrence used) — the user
            // still picks the account explicitly. The category's
            // linkedManualAssetId may still pre-fill via the effect below.
          }}
          label={(t) => (
            <>
              <span dir="auto" className="user-text truncate max-w-[110px]">{t.description}</span>
              <span className="opacity-60">·</span>
              <span className="font-medium">{formatCurrency(t.amount, baseCurrency)}</span>
            </>
          )}
        />
      )}
      <div className="grid grid-cols-[minmax(7rem,2fr)_3fr] gap-3">
        <TextField
          label={`${t('fin.tx.amount')} (${baseCurrency})`}
          inputMode="decimal"
          value={amount}
          onChange={setAmount}
          error={tried ? errors.amount : undefined}
        />
        <TextField label={t('fin.tx.description')} value={desc} onChange={setDesc} error={tried ? errors.desc : undefined} />
      </div>
      <PickerField
        label={t('frm.category')}
        value={categoryId}
        onChange={setCategoryId}
        options={[{ value: '', label: t('frm.noCategory') }, ...categories.map((c) => ({ value: c.id, label: `${c.icon ? `${c.icon} ` : ''}${c.name}` }))]}
      />
      {/* v1.22 (NCC#289): with no account, Save could never enable and nothing
          said why. The same hint and link as Add Transaction. */}
      {accounts.length === 0 ? (
        <div className="panel-2 p-3 text-[0.6875rem] text-text-muted">
          {t('fin.tx.noAccounts1')}
          <button
            type="button"
            onClick={() => {
              onDone();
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
          label={t('frm.account')}
          value={accountId || null}
          onChange={setAccountId}
          error={tried ? errors.account : undefined}
          options={accounts.map((a) => ({ value: a.id, label: a.name }))}
        />
      )}
      <button type="button" className="kit-btn kit-btn--primary w-full" onClick={() => void submit()}>
        {t('ql.saveExpense')}
      </button>
    </div>
  );
}

// v1.5 — daily Work self-assessment, also reachable here (the Home
// WorkRatingCard only shows weekday afternoons). One rating per day; tapping
// again before saving just changes the selection. Pre-fills today's rating
// if already logged.
function QuickWork({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const logs = useWorkQualityStore((s) => s.logs);
  const loaded = useWorkQualityStore((s) => s.loaded);
  const load = useWorkQualityStore((s) => s.load);
  const setRating = useWorkQualityStore((s) => s.setRating);

  const today = logs.find((l) => l.date === todayKey());
  const [rating, setRatingState] = useState<number>(today?.rating ?? 0);
  const [note, setNote] = useState<string>(today?.note ?? '');

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const submit = async () => {
    if (rating < 1) return;
    haptic.light(); // v1.22 (limecore#130)
    await setRating(rating, note.trim() || null);
    onDone();
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="sec mb-2">{t('ql.workQuestion')}</div>
        <div className="flex gap-2.5">
          {[1, 2, 3, 4, 5].map((n) => {
            const on = rating === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setRatingState(n)}
                aria-pressed={on}
                aria-label={t('ql.ratingOf', { n })}
                className={`press-spring flex-1 h-11 rounded-md border text-lg font-heading font-semibold transition-colors ${
                  on ? 'border-primary/60 bg-primary/10 text-primary' : 'border-border text-text-muted'
                }`}
              >
                {n}
              </button>
            );
          })}
        </div>
      </div>
      <textarea
        className="input resize-none h-16 text-sm"
        placeholder={t('ql.notePh')}
        maxLength={120}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button type="button" className="kit-btn kit-btn--primary w-full" onClick={() => void submit()} disabled={rating < 1}>
        {today ? t('ql.updateRating') : t('ql.saveRating')}
      </button>
    </div>
  );
}

function QuickTask({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [tried, setTried] = useState(false);
  // Default priority+category from the picked template; falls back to
  // medium/personal (the previous hard-coded behavior) for blank submissions.
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [category, setCategory] = useState<'study' | 'personal' | 'finance' | 'work'>('personal');
  const addTask = useTaskStore((s) => s.addTask);
  const templates = useTemplatesStore((s) => s.tasks);

  const submit = async () => {
    setTried(true);
    if (!title.trim()) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[role=dialog] [aria-invalid="true"]')?.focus());
      return;
    }
    haptic.light(); // v1.22 (limecore#130)
    await addTask({
      title: title.trim(),
      dueDate: joinDue(dueDate, dueTime),
      priority,
      category,
    });
    onDone();
  };

  return (
    <div className="flex flex-col gap-4">
      {templates.length > 0 && (
        <TemplateChips
          templates={templates}
          onPick={(t) => {
            setTitle(t.title);
            setPriority(t.priority);
            if (t.category) setCategory(t.category);
          }}
          label={(t) => <span dir="auto" className="user-text truncate max-w-[160px]">{t.title}</span>}
        />
      )}
      <TextField
        label={t('addtask.taskName')}
        placeholder={t('addtask.taskNamePlaceholder')}
        value={title}
        onChange={setTitle}
        error={tried && !title.trim() ? t('frm.enterTitle') : undefined}
      />
      <div className="grid grid-cols-[3fr_2fr] gap-3">
        <DateField
          label={t('frm.dueDate')}
          value={dueDate}
          onChange={(d) => {
            setDueDate(d);
            if (!dueTime) setDueTime('09:00');
          }}
        />
        <TimeField label={t('frm.dueTime')} value={dueTime} onChange={setDueTime} />
      </div>
      <ChipGroup label={t('frm.priority')} value={priority} onChange={setPriority} options={priorityOptions(t)} />
      <button type="button" className="kit-btn kit-btn--primary w-full" onClick={() => void submit()}>
        {t('addtask.saveTask')}
      </button>
    </div>
  );
}
