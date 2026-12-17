// v1.24 (NCC#379) — break mode on the Life page, under the weekly targets.
//
// One hairline row per breakable domain the profile counts (Studies, Work,
// Fitness). A row reads its state the way the target rows above read theirs:
// the domain at the start, the reading at the end, one control. An active
// break is the live reading (primary), a planned one is muted, none is just
// the "Add break" control, which opens a two-date form in place.
//
// Breaks are stored in the Life Profile (user_preferences.life_profile JSONB),
// so they sync like the targets with no schema change. See lib/lifeProfile.ts.
//
// The Studies row also shows the current or next break set in StudyDesk
// (lib/studyBreaks.ts), read-only and labelled as coming from there: it is
// edited in StudyDesk, so it gets no End / Remove control here.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../i18n/lazy/lifeBreak'; // life.break* (NCC#379)
import {
  BREAK_DOMAINS,
  addDaysToKey,
  type BreakDomain,
  type DomainKey,
  type LifeProfile,
} from '../lib/lifeProfile';
import { breakFor, withBreak, withBreakEnded } from '../lib/lifeBreaks';
import { studyDeskBreakFor, type StudyDeskBreak } from '../lib/studyBreaks';
import { dateKey } from '../lib/habitStreaks';
import { DOMAIN } from '../lib/themeColors';
import { formatShortDate } from '../utils/formatters';

const DOT: Record<BreakDomain, string> = {
  studies: DOMAIN.study,
  work: DOMAIN.work,
  fitness: DOMAIN.fitness,
};

interface Props {
  profile: LifeProfile;
  /** StudyDesk's breaks (Studies only), read-only. */
  studyDesk?: readonly StudyDeskBreak[];
  /** The profile's enabled domains; a break on a domain it doesn't count is noise. */
  domains: DomainKey[];
  onChange: (next: LifeProfile) => void;
}

export default function LifeBreaks({ profile, studyDesk = [], domains, onChange }: Props) {
  const { t } = useTranslation();
  const today = dateKey(new Date());
  const [adding, setAdding] = useState<BreakDomain | null>(null);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDaysToKey(today, 6));

  const rows = BREAK_DOMAINS.filter((d) => domains.includes(d));
  if (rows.length === 0) return null;

  const open = (d: BreakDomain) => {
    setFrom(today);
    setTo(addDaysToKey(today, 6));
    setAdding(d);
  };
  const save = () => {
    if (!adding || !from || !to) return;
    onChange(withBreak(profile, { domain: adding, from, to }));
    setAdding(null);
  };

  return (
    <div className="w-full mt-3 pt-3 border-t border-border px-1">
      <div className="sec">{t('life.breaks')}</div>
      <p className="text-[0.625rem] text-text-muted mt-0.5">{t('life.breaksSub')}</p>
      <ul className="mt-1.5 divide-y divide-border">
        {rows.map((d) => {
          const name = t(`domains.${d}`);
          const brk = breakFor(profile, d, today);
          const active = brk != null && brk.from <= today;
          const sd = d === 'studies' ? studyDeskBreakFor(studyDesk, today) : null;
          const sdActive = sd != null && sd.from <= today;
          return (
            <li key={d} className="py-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex-shrink-0 flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="w-2 h-2 rounded-full flex-shrink-0 border"
                    // A domain on break is a hollow dot: still its colour, not lit.
                    style={active || sdActive ? { borderColor: DOT[d] } : { background: DOT[d], borderColor: DOT[d] }}
                  />
                  <span className="text-[0.6875rem] text-text-muted truncate">{name}</span>
                </div>
                <div className="flex items-center justify-end gap-2 min-w-0">
                  {/* No reading when there is no break: the Add control says so. */}
                  {brk != null && (
                    <span
                      className={`font-mono text-[0.6875rem] tabular-nums text-end ${
                        active ? 'text-primary' : 'text-text-faint'
                      }`}
                    >
                      {active
                        ? t('life.breakUntil', { date: formatShortDate(brk.to) })
                        : t('life.breakPlanned', { from: formatShortDate(brk.from), to: formatShortDate(brk.to) })}
                    </span>
                  )}
                  {brk != null ? (
                    <button
                      type="button"
                      className="btn-ghost btn-sm flex-shrink-0"
                      aria-label={t(active ? 'life.breakEndAria' : 'life.breakRemoveAria', { domain: name })}
                      onClick={() => onChange(withBreakEnded(profile, brk, today))}
                    >
                      {t(active ? 'life.breakEnd' : 'life.breakRemove')}
                    </button>
                  ) : (
                    adding !== d && (
                      <button
                        type="button"
                        className="btn-ghost btn-sm flex-shrink-0"
                        aria-label={t('life.breakAddAria', { domain: name })}
                        onClick={() => open(d)}
                      >
                        {t('life.breakAdd')}
                      </button>
                    )
                  )}
                </div>
              </div>

              {sd != null && (
                // Read-only: set and edited in StudyDesk.
                <div className="mt-1 flex items-baseline justify-between gap-3 ps-3.5">
                  <span className="min-w-0 text-[0.625rem] text-text-faint truncate">
                    {sd.name ? `${sd.name} · ${t('life.fromStudyDesk')}` : t('life.fromStudyDesk')}
                  </span>
                  <span
                    className={`flex-shrink-0 font-mono text-[0.6875rem] tabular-nums text-end ${
                      sdActive ? 'text-primary' : 'text-text-faint'
                    }`}
                  >
                    {sdActive
                      ? t('life.breakUntil', { date: formatShortDate(sd.to) })
                      : t('life.breakPlanned', { from: formatShortDate(sd.from), to: formatShortDate(sd.to) })}
                  </span>
                </div>
              )}

              {adding === d && (
                <div className="mt-2 space-y-2" role="group" aria-label={t('life.breakAddAria', { domain: name })}>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="min-w-0">
                      <span className="block text-[0.625rem] uppercase tracking-wider text-text-muted mb-1">
                        {t('life.breakFrom')}
                      </span>
                      <input type="date" className="input py-2" value={from} onChange={(e) => setFrom(e.target.value)} />
                    </label>
                    <label className="min-w-0">
                      <span className="block text-[0.625rem] uppercase tracking-wider text-text-muted mb-1">
                        {t('life.breakTo')}
                      </span>
                      <input
                        type="date"
                        className="input py-2"
                        value={to}
                        min={from || undefined}
                        onChange={(e) => setTo(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setAdding(null)}>
                      {t('common.cancel')}
                    </button>
                    <button type="button" className="btn btn-sm" disabled={!from || !to} onClick={save}>
                      {t('common.save')}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
