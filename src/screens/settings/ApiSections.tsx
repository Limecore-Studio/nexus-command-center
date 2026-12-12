import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../components/ConfirmDialog';
import { X } from 'lucide-react';
import { setApiKey, clearApiKey, maskKey } from '../../api/keys';
import { allBudgetStats, type BudgetStats } from '../../api/cache';
import { Section } from './parts';
import { Row } from './rows';

// Free sources NCC reads without a key; names are brands, not copy.
const SOURCES: [name: string, tag: string][] = [
  ['CoinGecko', 'settings.tagFree'],
  ['Yahoo Finance', 'settings.tagFreeFallback'],
  ['Health Connect', 'settings.tagSamsung'],
];

// Settings > API keys and Settings > API usage today. Split out of
// Settings.tsx with their state (limecore#12).
export function ApiKeysSection() {
  const confirm = useConfirm();
  const { t } = useTranslation();
  const [finnhubKey, setFinnhubKey] = useState('');
  const [finnhubKey2, setFinnhubKey2] = useState('');
  // Which slot the user is currently editing — null means no editor open.
  const [editingSlot, setEditingSlot] = useState<null | 'finnhub' | 'finnhub2'>(null);
  const [keyDraft, setKeyDraft] = useState('');

  useEffect(() => {
    // Read both slots separately (getApiKey('finnhub') without the slot name
    // would round-robin and obscure which one is empty in the UI).
    void (async () => {
      const { Preferences } = await import('@capacitor/preferences');
      try {
        const k1 = await Preferences.get({ key: 'apikey_finnhub' });
        const k2 = await Preferences.get({ key: 'apikey_finnhub2' });
        setFinnhubKey(k1.value ?? '');
        setFinnhubKey2(k2.value ?? '');
      } catch {
        setFinnhubKey(localStorage.getItem('apikey_finnhub') ?? '');
        setFinnhubKey2(localStorage.getItem('apikey_finnhub2') ?? '');
      }
    })();
  }, []);

  const onSaveKey = async () => {
    if (!editingSlot || !keyDraft.trim()) return;
    await setApiKey(editingSlot, keyDraft.trim());
    if (editingSlot === 'finnhub') setFinnhubKey(keyDraft.trim());
    else setFinnhubKey2(keyDraft.trim());
    setEditingSlot(null);
    setKeyDraft('');
  };

  const onClearKey = async (slot: 'finnhub' | 'finnhub2') => {
    if (!(await confirm({ message: t('settings.clearKeyConfirm') }))) return;
    await clearApiKey(slot);
    if (slot === 'finnhub') setFinnhubKey('');
    else setFinnhubKey2('');
  };

  return (
    <>
      <Section title={t('settings.apiKeys')} foot={editingSlot ? undefined : t('settings.twoSlots')}>
        {editingSlot ? (
          <div className="set-pad">
            <label className="kit-label" htmlFor="finnhub-key">
              {editingSlot === 'finnhub' ? t('settings.finnhubSlot1') : t('settings.finnhubSlot2')}
            </label>
            <input
              id="finnhub-key"
              className="input set-input"
              placeholder={t('settings.finnhubPlaceholder')}
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              autoFocus
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
            <p className="kit-helper">{t('settings.finnhubHelp')}</p>
            <div className="set-actions set-actions--flush">
              <button type="button" className="kit-btn kit-btn--primary" onClick={onSaveKey} disabled={!keyDraft.trim()}>
                {t('common.save')}
              </button>
              <button type="button" className="kit-btn" onClick={() => setEditingSlot(null)}>
                {t('common.cancel')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Pass 2: a missing key is said plainly, not in warning colour. */}
            {!finnhubKey && !finnhubKey2 && <p className="set-msg">{t('settings.noFinnhubKey')}</p>}
            <FinnhubKeyRow
              label={t('settings.finnhubKey1')}
              value={finnhubKey}
              onEdit={() => {
                setKeyDraft('');
                setEditingSlot('finnhub');
              }}
              onClear={() => onClearKey('finnhub')}
            />
            <FinnhubKeyRow
              label={t('settings.finnhubKey2')}
              value={finnhubKey2}
              onEdit={() => {
                setKeyDraft('');
                setEditingSlot('finnhub2');
              }}
              onClear={() => onClearKey('finnhub2')}
            />
          </>
        )}
      </Section>
      <Section title={t('setx.grpSources')}>
        {SOURCES.map(([name, tag]) => (
          <Row key={name} title={name} value={t(tag)} />
        ))}
      </Section>
    </>
  );
}

export function ApiUsageSection() {
  const { t } = useTranslation();
  const [budgets, setBudgets] = useState<BudgetStats[]>([]);

  useEffect(() => {
    // HYG-4: The initial read pairs with the 5s interval below; both write the same
    // state, and dropping this one would leave the panel blank until the first
    // tick.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBudgets(allBudgetStats());
    // Refresh budget meters every 5s while the screen is open so the user
    // sees usage tick up as the app fires background refreshes.
    const id = setInterval(() => setBudgets(allBudgetStats()), 5000);
    return () => clearInterval(id);
  }, []);

  return (
    <Section title={t('settings.apiUsageToday')} foot={t('settings.apiUsageResets')}>
      {budgets.map((b) => {
        const pct = b.max > 0 ? Math.min(100, (b.used / b.max) * 100) : 0;
        const exhausted = b.used >= b.max;
        return (
          <div key={b.provider} className="set-pad">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="capitalize">{b.provider}</span>
              <span className={`set-mono ${exhausted ? 'text-danger-ink' : 'text-text-muted'}`}>
                {b.used} / {b.max}
              </span>
            </div>
            <div className="h-1 bg-surface2 rounded-sm overflow-hidden">
              <div
                className={`h-full ${exhausted ? 'bg-danger-ink' : pct > 75 ? 'bg-warning' : 'bg-text-muted'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </Section>
  );
}

// Row for one Finnhub key slot. Shows masked value + "Set" button when empty,
// or masked value + edit/remove actions when populated. Keeps the visual
// uniform between filled and empty so users see the slot exists.
function FinnhubKeyRow({
  label,
  value,
  onEdit,
  onClear,
}: {
  label: string;
  value: string;
  onEdit: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Row
      title={label}
      sub={<span className={value ? 'set-mono' : undefined}>{value ? maskKey(value) : t('settings.notSet')}</span>}
      trail={
        <span className="set-btns">
          <button type="button" className="kit-btn" onClick={onEdit}>
            {value ? t('common.edit') : t('settings.set')}
          </button>
          {value && (
            <button type="button" className="kit-ic-btn" onClick={onClear} aria-label={t('common.delete')} title={t('common.delete')}>
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </span>
      }
    />
  );
}
