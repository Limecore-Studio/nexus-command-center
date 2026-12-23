// ─── v1.5 Life Profile settings screen ──────────────────────────────────
//
// Dedicated screen (reached from Settings → Life Profile) for choosing which
// life domains feed the Life Score and how they're weighted.
//
//   - Student / Professional presets apply immediately (equal-weighted mixes).
//   - Custom reveals a per-domain editor: a checkbox to include/exclude each
//     domain and a slider for its weight. Adjusting any slider auto-rebalances
//     the other enabled domains so the total always lands on 100% — so there's
//     no invalid state to "save"; changes persist (debounced) automatically.
//
// Cyber Slate Glass — pill selector, panel rows, cyan accents.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/kit/Layout';
import { useLifeProfileStore } from '../store/useLifeProfileStore';
import {
  DOMAIN_KEYS,
  MIN_DOMAIN_WEIGHT,
  MIN_ENABLED_DOMAINS,
  type DomainKey,
  type LifeProfile,
  type LifeProfilePreset,
  enabledDomains,
  presetKeepingTargets,
  withDomainEnabled,
  withWeight,
  MIN_WEEKLY_WORKOUT_TARGET,
  MAX_WEEKLY_WORKOUT_TARGET,
  currentWeeklyTarget,
  withWeeklyTarget,
  MIN_WEEKLY_STUDY_TARGET_MINUTES,
  MAX_WEEKLY_STUDY_TARGET_MINUTES,
  STUDY_TARGET_STEP_MINUTES,
  currentStudyTarget,
} from '../lib/lifeProfile';
import { formatStudyDuration } from '../lib/studyDuration';
import { withStudyBaseline } from '../lib/studyTargetEdit';
import '../i18n/lazy/studyTarget'; // life.dur*, lifeProfile.studyTarget* (NCC#360)
import { startOfWeek } from '../lib/crossDomainSignals';
import { dateKey } from '../lib/habitStreaks';
import Glyph from '../components/Glyph';
import { formatPercent } from '../utils/formatters';

const PRESETS: { key: LifeProfilePreset; labelKey: string }[] = [
  { key: 'student', labelKey: 'lifeProfile.student' },
  { key: 'professional', labelKey: 'lifeProfile.professional' },
  { key: 'custom', labelKey: 'lifeProfile.custom' },
];

const DOMAIN_NOTE_KEY: Record<DomainKey, string> = {
  finance: 'lifeProfile.noteFinance',
  fitness: 'lifeProfile.noteFitness',
  studies: 'lifeProfile.noteStudies',
  work: 'lifeProfile.noteWork',
  habits: 'lifeProfile.noteHabits',
};

export default function LifeProfileSettings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const profile = useLifeProfileStore((s) => s.profile);
  const setProfile = useLifeProfileStore((s) => s.setProfile);

  // Local working copy so slider drags feel instant; persistence is debounced.
  const [draft, setDraft] = useState<LifeProfile>(profile);
  const lastPersisted = useRef<string>(JSON.stringify(profile));

  // Pull external updates (cloud load) into the draft when they differ and the
  // user isn't mid-edit on a custom profile.
  useEffect(() => {
    const incoming = JSON.stringify(profile);
    if (incoming !== JSON.stringify(draft) && incoming !== lastPersisted.current) {
      setDraft(profile);
      lastPersisted.current = incoming;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // Debounced persistence of custom edits.
  useEffect(() => {
    const serialized = JSON.stringify(draft);
    if (serialized === lastPersisted.current) return;
    const t = setTimeout(() => {
      void setProfile(draft);
      lastPersisted.current = serialized;
    }, 400);
    return () => clearTimeout(t);
  }, [draft, setProfile]);

  const isCustom = draft.preset === 'custom';
  const enabled = enabledDomains(draft);
  const workoutTarget = currentWeeklyTarget(draft);

  // Effective from the current week, never retroactively. Closed weeks keep the
  // target they were lived under — see `weeklyTargets` in lib/lifeProfile.
  const onWorkoutTarget = (next: number) => {
    setDraft((d) => withWeeklyTarget(d, next, dateKey(startOfWeek(new Date()))));
  };

  // v1.23 (NCC#360) — same rule for the study target.
  const studyTarget = currentStudyTarget(draft);
  const onStudyTarget = (next: number) => {
    setDraft((d) => withStudyBaseline(d, next, dateKey(startOfWeek(new Date()))));
  };

  const onPreset = (preset: LifeProfilePreset) => {
    if (preset === 'custom') {
      // Seed a custom profile from the current weights (mark preset custom).
      // NCC#363 — keep the targets; only the domain mix changes.
      setDraft({ ...draft, preset: 'custom', domains: { ...draft.domains } });
      return;
    }
    // NCC#363 — from the draft, not the store, so a target changed in the last
    // 400 ms (not yet persisted) survives the preset switch too.
    const next = presetKeepingTargets(preset, draft);
    setDraft(next);
    lastPersisted.current = JSON.stringify(next);
    void setProfile(next);
  };

  return (
    <>
      <PageHeader title={t('lifeProfile.title')} back={{ onClick: () => navigate('/settings') }} />
      <div className="space-y-4">
        <p className="text-xs text-text-muted px-1 leading-relaxed">
          {t('lifeProfile.blurb')}
        </p>

        {/* Preset selector */}
        <div className="flex gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => onPreset(p.key)}
              className={`flex-1 pill pill-lg justify-center ${draft.preset === p.key ? 'pill-on' : ''}`}
            >
              {t(p.labelKey)}
            </button>
          ))}
        </div>

        {/* Domain editor */}
        <div className="panel p-4 space-y-4">
          {DOMAIN_KEYS.map((key) => {
            const weight = draft.domains[key];
            const on = weight > 0;
            const canDisable = enabled.length > MIN_ENABLED_DOMAINS;
            return (
              <div key={key} className={on ? '' : 'opacity-50'}>
                <div className="flex items-center gap-3 mb-2">
                  <button
                    onClick={() => {
                      if (!isCustom) {
                        // Toggling a domain implicitly switches to custom.
                        setDraft(withDomainEnabled({ ...draft, preset: 'custom' }, key, !on));
                      } else {
                        setDraft(withDomainEnabled(draft, key, !on));
                      }
                    }}
                    disabled={on && !canDisable}
                    aria-pressed={on}
                    aria-label={`${t(`domains.${key}`)} ${on ? t('lifeProfile.enabled') : t('lifeProfile.disabled')}`}
                    className={`w-5 h-5 rounded-md border flex items-center justify-center flex-shrink-0 transition-colors ${
                      on ? 'border-primary bg-primary/15 text-primary' : 'border-border text-transparent'
                    } ${on && !canDisable ? 'opacity-60' : ''}`}
                  >
                    <Glyph name="check" size={11} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm">{t(`domains.${key}`)}</div>
                    <div className="text-[0.625rem] text-text-muted">{t(DOMAIN_NOTE_KEY[key])}</div>
                  </div>
                  <div className={`font-heading text-sm font-semibold tabular-nums ${on ? 'text-primary' : 'text-text-muted'}`}>
                    {formatPercent(weight, 0)}
                  </div>
                </div>
                <input
                  type="range"
                  min={MIN_DOMAIN_WEIGHT}
                  max={100}
                  step={1}
                  value={on ? weight : 0}
                  disabled={!on}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setDraft(withWeight(isCustom ? draft : { ...draft, preset: 'custom' }, key, v));
                  }}
                  className="w-full accent-primary disabled:opacity-40"
                  aria-label={t('lifeProfile.weightAria', { domain: t(`domains.${key}`) })}
                />
              </div>
            );
          })}

          <div className="flex items-center justify-between pt-2 border-t border-border">
            <span className="sec">{t('lifeProfile.total')}</span>
            <span className="font-heading text-sm font-semibold text-success">100%</span>
          </div>
        </div>

        {isCustom && (
          <div className="flex gap-2">
            <button className="btn-ghost flex-1 text-xs py-2" onClick={() => onPreset('student')}>
              {t('lifeProfile.resetStudent')}
            </button>
            <button className="btn-ghost flex-1 text-xs py-2" onClick={() => onPreset('professional')}>
              {t('lifeProfile.resetProfessional')}
            </button>
          </div>
        )}

        {/* v1.9 (Item 3) — the fitness sub-score used to measure everyone
            against a hardcoded 3 workouts/week. Setting this applies from the
            current week forward; weeks already closed keep the target they
            were lived under, so raising it doesn't retroactively spoil your
            history. */}
        <div className="card p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm">{t('lifeProfile.workoutTarget')}</div>
              <div className="text-[0.625rem] text-text-muted">
                {t('lifeProfile.workoutTargetSub')}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                className="btn-ghost w-9 h-9 flex items-center justify-center text-lg leading-none"
                aria-label={t('lifeProfile.workoutTargetLess')}
                disabled={workoutTarget <= MIN_WEEKLY_WORKOUT_TARGET}
                onClick={() => onWorkoutTarget(workoutTarget - 1)}
              >
                −
              </button>
              <span className="text-base tabular-nums w-6 text-center" aria-live="polite">
                {workoutTarget}
              </span>
              <button
                type="button"
                className="btn-ghost w-9 h-9 flex items-center justify-center text-lg leading-none"
                aria-label={t('lifeProfile.workoutTargetMore')}
                disabled={workoutTarget >= MAX_WEEKLY_WORKOUT_TARGET}
                onClick={() => onWorkoutTarget(workoutTarget + 1)}
              >
                +
              </button>
            </div>
          </div>
        </div>

        {/* v1.23 (NCC#360) — the study sub-score used to measure everyone
            against a hardcoded 240 min/week. Same history rule as the workout
            target above: applies from this week on. Half-hour steps. */}
        <div className="card p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm">{t('lifeProfile.studyTarget')}</div>
              <div className="text-[0.625rem] text-text-muted">
                {t('lifeProfile.studyTargetSub')}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                className="btn-ghost w-9 h-9 flex items-center justify-center text-lg leading-none"
                aria-label={t('lifeProfile.studyTargetLess')}
                disabled={studyTarget <= MIN_WEEKLY_STUDY_TARGET_MINUTES}
                onClick={() => onStudyTarget(studyTarget - STUDY_TARGET_STEP_MINUTES)}
              >
                −
              </button>
              <span className="text-sm tabular-nums min-w-[4.5rem] text-center whitespace-nowrap" aria-live="polite">
                {formatStudyDuration(studyTarget, t)}
              </span>
              <button
                type="button"
                className="btn-ghost w-9 h-9 flex items-center justify-center text-lg leading-none"
                aria-label={t('lifeProfile.studyTargetMore')}
                disabled={studyTarget >= MAX_WEEKLY_STUDY_TARGET_MINUTES}
                onClick={() => onStudyTarget(studyTarget + STUDY_TARGET_STEP_MINUTES)}
              >
                +
              </button>
            </div>
          </div>
        </div>

        <p className="text-[0.625rem] text-text-muted text-center px-2">
          {t('lifeProfile.footer', { min: MIN_ENABLED_DOMAINS, weight: MIN_DOMAIN_WEIGHT })}
        </p>
      </div>
    </>
  );
}
