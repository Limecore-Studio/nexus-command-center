// v1.22 (limecore#122, Design H) — AI on the user's own Gemini key.
//
// The key (masked, with set and clear), the model name, a Test that makes one
// tiny request, and what happens to the data. The AI switch is rendered by the
// caller and stays locked off until a key is set: no key, no AI request.
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { maskKey } from '../../api/keys';
import { X } from 'lucide-react';
import { Group, Row } from './rows';
import {
  clearAiKey,
  DEFAULT_AI_MODEL,
  generate,
  getAiKey,
  getAiModel,
  setAiKey,
  setAiModel,
  type AiError,
} from '../../lib/aiProvider';

export default function AiSection({
  enabled,
  onEnabled,
  toggle,
}: {
  enabled: boolean;
  onEnabled: (on: boolean) => void | Promise<void>;
  toggle: (locked: boolean) => ReactNode;
}) {
  const { t } = useTranslation();
  // undefined while the stored key is still loading: the switch-off below
  // must wait for the answer, or it turned AI off on every visit.
  const [key, setKey] = useState<string | undefined>(undefined);
  const [model, setModel] = useState(DEFAULT_AI_MODEL);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<'ok' | AiError | null>(null);

  useEffect(() => {
    void getAiKey().then((k) => setKey(k ?? ''));
    void getAiModel().then(setModel);
  }, []);

  // No key means AI is off, whatever was switched on before.
  useEffect(() => {
    if (key === '' && enabled) void onEnabled(false);
  }, [key, enabled, onEnabled]);

  const saveKey = async () => {
    const v = draft.trim();
    await setAiKey(v);
    setKey(v);
    setEditing(false);
    setDraft('');
    setResult(null);
  };

  const test = async () => {
    setTesting(true);
    setResult(null);
    const res = await generate({ prompt: 'Reply with the single word: ok', maxTokens: 5, temperature: 0, model });
    setResult(res.ok ? 'ok' : res.error);
    setTesting(false);
  };

  return (
    // v1.24 (NCC#423): the switch leads the group; the key and the model
    // follow. Consent has to be informed where it is given, so the terms sit
    // under this group (its footnote) and not only in the policy.
    <Group label={t('setx.grpAi')} foot={t('ai.terms')}>
      {toggle(!key)}
      {key === '' && <p className="set-msg">{t('ai.needKey')}</p>}
      <Row
        title={t('ai.keyLabel')}
        sub={<span className={key ? 'set-mono' : undefined}>{key ? maskKey(key) : t('settings.notSet')}</span>}
        info={{ title: t('ai.keyLabel'), body: t('ai.keyHelp') }}
        trail={
          <span className="set-btns">
            <button type="button" className="kit-btn" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
              {key ? t('common.edit') : t('settings.set')}
            </button>
            {key && (
              <button
                type="button"
                className="kit-ic-btn"
                aria-label={t('common.delete')}
                title={t('common.delete')}
                onClick={async () => {
                  await clearAiKey();
                  setKey('');
                  setResult(null);
                }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </span>
        }
      />
      {editing && (
        <div className="set-pad">
          <div className="flex gap-2">
            <input
              className="input set-input"
              type="password"
              autoComplete="off"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={t('ai.keyLabel')}
            />
            <button type="button" className="kit-btn kit-btn--primary" disabled={!draft.trim()} onClick={() => void saveKey()}>
              {t('common.save')}
            </button>
          </div>
        </div>
      )}
      <label className="set-pad">
        <span className="set-title">{t('ai.model')}</span>
        <input
          className="input set-input set-mono"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          onBlur={() => void setAiModel(model)}
          spellCheck={false}
          autoCapitalize="off"
        />
        <span className="kit-helper">{t('ai.modelHint', { model: DEFAULT_AI_MODEL })}</span>
      </label>
      <div className="set-actions">
        <button type="button" className="kit-btn" disabled={!key || testing} onClick={() => void test()}>
          {testing ? t('ai.testing') : t('ai.test')}
        </button>
        {result && (
          <span role="status" className={`self-center text-sm ${result === 'ok' ? 'text-success' : 'text-warning'}`}>
            {result === 'ok' ? t('ai.testOk') : t(`ai.err.${result}`)}
          </span>
        )}
      </div>
    </Group>
  );
}
