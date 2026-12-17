// v1.24 polish kit — a gallery of every kit piece, for checking the kit in a
// browser before screens adopt it (390 / 1024 / 1440, Instrument and Rack,
// 150 % text, Arabic). DEV BUILDS ONLY: App.tsx mounts /dev/kit behind
// import.meta.env.DEV, so neither the route nor this chunk ships. It lives in
// src/dev, outside the screens and components the hardcoded-text test scans,
// because its sample labels are fixed English on purpose; the kit's own
// strings (kit.*) are translated and show in the chosen language.

import { useCallback, useState } from 'react';
import { useConfirm } from '../components/ConfirmDialog';
import { useShellTier } from '../lib/useShell';
import { formatLocale, localDateKey } from '../utils/formatters';
import { ChipGroup, Segmented, Stepper, Switch, TextField } from '../components/kit/Fields';
import { useKitForm } from '../components/kit/hooks';
import { EmptyState, ListDetail, PageHeader, SectionHeader } from '../components/kit/Layout';
import { ListRow } from '../components/kit/Menu';
import { Sheet, FormSheet } from '../components/kit/Overlay';
import { DateField, PickerField, TimeField } from '../components/kit/Pickers';

const ACCOUNTS = ['Checking', 'Savings', 'Säästötili', 'Brokerage', 'Cash', 'Credit card', 'Pension', 'Crypto', 'Loan', 'Mortgage', 'Travel fund', 'Emergency']
  .map((label, i) => ({ value: `a${i}`, label, mark: ['#E8A33D', '#7E8C46', '#4D7EA8', '#B98A3C'][i % 4] }));
const FEW = ACCOUNTS.slice(0, 4);
const ROWS = ['Groceries', 'Rent', 'Gym membership', 'Coffee with a very long description that wraps'];

type Draft = { name: string; amount: string; account: string; date: string; time: string; kind: string; tags: string[]; hours: number; repeat: boolean };

export default function KitGallery() {
  const tier = useShellTier();
  const confirm = useConfirm();
  const [rows, setRows] = useState(ROWS);
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const [info, setInfo] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const remove = async (r: string) => {
    if (await confirm({ message: `Delete ${r}?`, confirmLabel: 'Delete' })) setRows((x) => x.filter((y) => y !== r));
  };

  const list = (
    <div>
      <SectionHeader label="Transactions" addLabel="Add" onAdd={() => setForm(true)} collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} id="kit-rows" />
      <div id="kit-rows" hidden={collapsed}>
        {rows.map((r) => (
          <ListRow key={r} label={r} onEdit={() => setSelected(r)} onDelete={() => remove(r)}>
            <span className="kit-grow">{r}</span>
            <span className="font-mono text-sm text-text-muted">−12,40 €</span>
          </ListRow>
        ))}
        {!rows.length && <EmptyState text="Your spending shows here once you log it." actionLabel="Log expense" onAction={() => setForm(true)} />}
      </div>
      <SectionHeader label="Loading" />
      <EmptyState text="" loading />
    </div>
  );

  return (
    <div className="pb-24">
      <PageHeader
        title="Kit gallery"
        date={new Date().toLocaleDateString(formatLocale())}
        back={{ onClick: () => history.back() }}
        primary={{ label: 'Log', onClick: () => setForm(true) }}
        more={[
          { label: 'Info sheet', onSelect: () => setInfo(true) },
          { label: 'Disabled item', onSelect: () => {}, disabled: true },
          { label: 'Delete all…', onSelect: () => remove('everything'), danger: true },
        ]}
      />
      <div className="px-4 lg:px-8 py-4 max-w-[1200px]">
        <ListDetail
          tier={tier}
          list={list}
          detail={selected && tier !== 'phone' ? <p className="text-text">{selected}</p> : tier === 'phone' && selected ? (
            <div>
              <button type="button" className="kit-btn" onClick={() => setSelected(null)}>Back to list</button>
              <p className="text-text mt-4">{selected}</p>
            </div>
          ) : undefined}
          empty={<EmptyState text="Pick a transaction to see it here." />}
        />
      </div>
      {form && <GalleryForm onClose={() => setForm(false)} />}
      <Sheet open={info} title="About this number" onClose={() => setInfo(false)}>
        <p className="text-sm text-text leading-relaxed">An info sheet: a title, a close button and text. Esc and the scrim close it, and focus returns to the menu button.</p>
      </Sheet>
    </div>
  );
}

function GalleryForm({ onClose }: { onClose: () => void }) {
  const validate = useCallback((v: Draft) => ({
    name: v.name.trim() ? undefined : 'Name it, so you can find it later.',
    amount: /^\d+([.,]\d{1,2})?$/.test(v.amount) ? undefined : 'Enter an amount like 12.40.',
    account: v.account ? undefined : 'Pick an account.',
  }), []);
  const f = useKitForm<Draft>(
    { name: '', amount: '', account: '', date: localDateKey(new Date()), time: '', kind: 'expense', tags: [], hours: 4, repeat: false },
    validate,
  );
  return (
    <FormSheet
      title="New transaction"
      submitLabel="Add transaction"
      dirty={f.dirty}
      onClose={onClose}
      onSubmit={() => {
        if (!f.submit(['name', 'amount', 'account'])) return false;
        onClose();
      }}
      deleteLabel="Delete transaction"
      onDelete={onClose}
    >
      <Segmented label="Type" value={f.values.kind} onChange={(v) => f.set('kind', v)}
        options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }]} />
      <TextField label="Name" value={f.values.name} onChange={(v) => f.set('name', v)} onBlur={() => f.blur('name')} error={f.errors.name} placeholder="e.g. Groceries" />
      <TextField label="Amount" value={f.values.amount} onChange={(v) => f.set('amount', v)} onBlur={() => f.blur('amount')} error={f.errors.amount} inputMode="decimal" helper="In euros." />
      <PickerField label="Account" value={f.values.account} options={ACCOUNTS} onChange={(v) => f.set('account', v)} onBlur={() => f.blur('account')} error={f.errors.account} />
      <PickerField label="Account (four options)" value={f.values.account} options={FEW} onChange={(v) => f.set('account', v)} />
      <DateField label="Date" value={f.values.date} onChange={(v) => f.set('date', v)} />
      <TimeField label="Time" value={f.values.time} onChange={(v) => f.set('time', v)} />
      <ChipGroup label="Tags" multi value={f.values.tags} onChange={(v) => f.set('tags', v)}
        options={[{ value: 'food', label: 'Food' }, { value: 'work', label: 'Work' }, { value: 'fun', label: 'Fun' }]} />
      <Stepper label="Study target" value={f.values.hours} onChange={(v) => f.set('hours', v)} min={0} max={6} helper="Adjusted for this week · your usual is 4 h" format={(n) => `${n} h`} />
      <Switch label="Repeats monthly" helper="Logs it on the same day each month." checked={f.values.repeat} onChange={(v) => f.set('repeat', v)} />
    </FormSheet>
  );
}
