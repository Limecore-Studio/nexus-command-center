// ─── v1.6 First-run onboarding ───────────────────────────────────────────
//
// Shown once on a fresh install (no Life Profile configured, onboarding flag
// unset). Four steps, skippable at every one:
//   1. Welcome      — NCC branding and the language picker
//   2. Life Profile — Student / Professional preset picker (fine-tuning lives
//                     in Settings)
//   3. Domains      — confirm which domains are active, one-line descriptions
//   4. First thing  — one ready habit to tap, or one task to type (NCC#590)
// Then lands on Home.
//
// The picked preset is saved when setup closes, not on the tap: a saved profile
// counts as "already set up" (lib/onboarding.ts), so saving it early ended
// setup at the next re-render or restart.
//
// Cyber Slate Glass — panel surfaces, pill selector, cyan accents, the app's
// ambient mesh shows through from the shell behind.

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLifeProfileStore } from '../store/useLifeProfileStore';
import {
  DOMAIN_KEYS,
  enabledDomains,
  presetProfile,
  type DomainKey,
  type LifeProfilePreset,
} from '../lib/lifeProfile';
import { setOnboarded } from '../lib/onboarding';
import { readyHabits, saveFirstHabit, saveFirstTask } from '../lib/firstThing';
import { compositionTracking, isComposing } from '../lib/imeSubmit';
import { type Lang } from '../i18n';
import '../i18n/lazy/setup';
import LanguageGrid from '../components/LanguageGrid';
import Glyph from '../components/Glyph';

interface Props {
  /** Called when the wizard finishes or is skipped. Parent flips the gate. */
  onDone: () => void;
}

export default function Onboarding({ onDone }: Props) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const currentLang = (i18n.language || 'en').split('-')[0] as Lang;
  const profile = useLifeProfileStore((s) => s.profile);
  const setProfile = useLifeProfileStore((s) => s.setProfile);
  const [step, setStep] = useState(0);
  // Null until a preset is tapped: nothing is saved for one only highlighted.
  const [chosen, setChosen] = useState<Exclude<LifeProfilePreset, 'custom'> | null>(null);
  const picked = chosen ?? profile.preset;
  const draft = chosen ? presetProfile(chosen) : profile;
  const [task, setTask] = useState('');
  // A second tap must not add twice, and the second half of a double tap on the
  // last Continue must not pick whatever appears under the finger: the last
  // step takes taps a moment after it shows.
  const saving = useRef(false);
  const armed = useRef(false);
  useEffect(() => {
    if (step !== 3) return;
    const id = setTimeout(() => (armed.current = true), 400);
    return () => {
      clearTimeout(id);
      armed.current = false;
    };
  }, [step]);

  const presets: { key: Exclude<LifeProfilePreset, 'custom'>; descKey: string }[] = [
    { key: 'student', descKey: 'onboarding.presetStudentDesc' },
    { key: 'professional', descKey: 'onboarding.presetProfessionalDesc' },
  ];

  const domainNote: Record<DomainKey, string> = {
    finance: t('onboarding.domainFinance'),
    fitness: t('onboarding.domainFitness'),
    studies: t('onboarding.domainStudies'),
    work: t('onboarding.domainWork'),
    habits: t('onboarding.domainHabits'),
  };

  function finish() {
    if (chosen) void setProfile(presetProfile(chosen));
    setOnboarded();
    onDone();
    navigate('/', { replace: true });
  }

  function later() {
    if (saving.current || !armed.current) return;
    finish();
  }

  async function add(save: (title: string) => Promise<void>, title: string) {
    if (saving.current || !armed.current || !title.trim()) return;
    saving.current = true;
    try {
      await save(title);
    } catch (e) {
      // Stay on the step: tap again, or "Later".
      console.warn('[onboarding] first item not saved:', (e as Error).message);
      saving.current = false;
      return;
    }
    finish();
  }

  const enabled = enabledDomains(draft);
  const habitKeys = readyHabits(draft);

  return (
    <div className="onb-screen min-h-full bg-bg text-text flex flex-col items-center justify-center px-5 py-8">
      {/* v1.9 Item 14 — Onboarding renders outside AppShell too, so it kept
          its 448px phone column on desktop. Same per-tier scale-up as
          LockScreen and Login; still centred, since a first-run wizard
          stretched across the full width would read worse, not better. */}
      <div className="onb-rise relative z-10 w-full max-w-md tablet:max-w-lg desktop:max-w-2xl space-y-5 desktop:space-y-7">
        {/* Brand */}
        <div className="text-center">
          <div className="onb-wordmark font-heading text-3xl font-bold tracking-tight text-text uppercase">
            {t('app.name')}
          </div>
          <div className="text-[0.6875rem] uppercase tracking-[0.18em] text-text-muted mt-1">
            {t('app.tagline')}
          </div>
        </div>

        {/* Progress rail — four steps */}
        <div className="onb-rail">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`onb-seg${i < step ? ' on' : ''}${i === step ? ' cur' : ''}`}><i /></span>
          ))}
        </div>

        {/* Step card */}
        <div className="onb-card p-6 space-y-5">
          <div className="onb-body space-y-5" key={step}>
          {step === 0 && (
            <div className="space-y-4 text-center">
              <h1 className="font-heading text-2xl font-bold">{t('onboarding.welcomeTitle')}</h1>
              <p className="text-sm text-text-muted leading-relaxed">{t('onboarding.welcomeBody')}</p>
              <LanguageGrid current={currentLang} variant="onboarding" />
              <button className="btn w-full" onClick={() => setStep(1)}>
                {t('onboarding.getStarted')}
              </button>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h1 className="font-heading text-xl font-bold">{t('onboarding.profileTitle')}</h1>
              <p className="text-sm text-text-muted leading-relaxed">{t('onboarding.profileBody')}</p>
              <div className="space-y-2">
                {presets.map((p) => (
                  <button
                    key={p.key}
                    onClick={() => setChosen(p.key)}
                    aria-pressed={picked === p.key}
                    className={`w-full text-start panel-2 p-3 border transition-colors ${
                      picked === p.key ? 'border-primary bg-primary/10' : 'border-border'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{t(`onboarding.preset_${p.key}`)}</span>
                      {picked === p.key && <Glyph name="check" size={13} className="text-primary" />}
                    </div>
                    <div className="text-[0.6875rem] text-text-muted mt-0.5">{t(p.descKey)}</div>
                  </button>
                ))}
              </div>
              <p className="text-[0.625rem] text-text-muted text-center">{t('onboarding.profileCustomHint')}</p>
              <button className="btn w-full" onClick={() => setStep(2)}>
                {t('common.continue')}
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h1 className="font-heading text-xl font-bold">{t('onboarding.domainsTitle')}</h1>
              <p className="text-sm text-text-muted leading-relaxed">{t('onboarding.domainsBody')}</p>
              <div className="space-y-2">
                {DOMAIN_KEYS.map((key) => {
                  const on = enabled.includes(key);
                  return (
                    <div
                      key={key}
                      className={`flex items-center gap-3 panel-2 p-3 ${on ? '' : 'opacity-40'}`}
                    >
                      <div
                        className={`w-5 h-5 rounded-md border flex items-center justify-center flex-shrink-0 ${
                          on ? 'border-primary bg-primary/15 text-primary' : 'border-border text-transparent'
                        }`}
                      >
                        <Glyph name="check" size={11} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm">{t(`domains.${key}`)}</div>
                        <div className="text-[0.625rem] text-text-muted">{domainNote[key]}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button className="btn w-full" onClick={() => setStep(3)}>
                {t('common.continue')}
              </button>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h1 className="font-heading text-xl font-bold">{t('firstThing.title')}</h1>
              <p className="text-sm text-text-muted leading-relaxed">
                {t(habitKeys.length > 0 ? 'firstThing.body' : 'firstThing.bodyTaskOnly')}
              </p>
              {habitKeys.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {habitKeys.map((key) => (
                    <button
                      key={key}
                      onClick={() => void add(saveFirstHabit, t(`firstThing.habits.${key}`))}
                      className="panel-2 p-3 text-sm text-start border border-border transition-colors"
                    >
                      {t(`firstThing.habits.${key}`)}
                    </button>
                  ))}
                </div>
              )}
              <div className="space-y-2">
                <input
                  className="input w-full"
                  // Empty, the hint follows the page; typed, the text follows itself.
                  dir={task ? 'auto' : undefined}
                  value={task}
                  onChange={(e) => setTask(e.target.value)}
                  {...compositionTracking}
                  onKeyDown={(e) => {
                    if (isComposing(e)) return;
                    if (e.key === 'Enter') void add(saveFirstTask, task);
                  }}
                  enterKeyHint="done"
                  aria-label={t('firstThing.taskLabel')}
                  placeholder={t('firstThing.taskPlaceholder')}
                />
                <button className="btn w-full" disabled={!task.trim()} onClick={() => void add(saveFirstTask, task)}>
                  {t('firstThing.addTask')}
                </button>
              </div>
              <button className="btn-ghost w-full text-sm" onClick={later}>
                {t('firstThing.later')}
              </button>
            </div>
          )}
          </div>
        </div>

        {/* Back from the second step on; Skip on every step except the last,
            which has its own "later". */}
        <div className="flex justify-center gap-2">
          {step > 0 && (
            <button
              className="text-xs uppercase tracking-wider text-text-muted py-3 px-4"
              onClick={() => setStep(step - 1)}
            >
              {t('common.back')}
            </button>
          )}
          {step < 3 && (
            <button className="text-xs uppercase tracking-wider text-text-muted py-3 px-4" onClick={finish}>
              {t('onboarding.skip')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
