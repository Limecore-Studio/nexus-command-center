// v1.24 (NCC#423) — the smaller Settings subpages: Sync, Appearance,
// Language, Privacy & AI, Use NCC on your computer, Help & feedback, About.
// Each was a section of the one long Settings column; the rows say the same
// things, regrouped per the pass-2 "where things moved" list.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Capacitor } from '@capacitor/core';
import { Coffee, MessageCircle, MessageSquarePlus, RefreshCw, Upload } from 'lucide-react';
import pkg from '../../../package.json';
import ThemePicker from '../../components/ThemePicker';
import { LANGUAGE_NAMES, SUPPORTED_LANGS, setLanguage, type Lang } from '../../i18n';
import { useShellTier } from '../../lib/useShell';
import { formatLocale, formatPercent } from '../../utils/formatters';
import { useSettingsStore, UI_SCALES } from '../../store/useSettingsStore';
import { useSessionStore } from '../../store/useSessionStore';
import { useSyncStore } from '../../store/useSyncStore';
import { useRealtimeState, type RealtimeState } from '../../lib/realtimeState';
import { IS_DESKTOP } from '../../lib/desktop';
import { checkForDesktopUpdate, runDesktopUpdateAction, useDesktopUpdate } from '../../lib/desktopUpdate';
import { setUpdateCheckEnabled } from '../../lib/fdroidUpdate';
import { setConsent, useConsent } from '../../lib/usageConsent';
import { setErrorReportsEnabled, useErrorReportsEnabled } from '../../lib/errorReports';
import { computerAppsOffered, DESKTOP_DOWNLOAD_URL, WEB_APP_URL } from '../../lib/computerApps';
import AiSection from './AiSection';
import FeedbackSheet from './FeedbackSection';
import { Group, PickerRow, Row, StatusRow, StatusValue, SwitchRow, type Tone } from './rows';
import { useSyncSummary } from './status';
import '../../i18n/lazy/consent'; // settings.appOpens* (loaded with this screen)

// ── Sync ────────────────────────────────────────────────────────────────────

const LIVE_TONE: Record<RealtimeState, Tone> = { live: 'ok', connecting: 'warn', down: 'warn', off: 'muted' };

export function SyncPage({ onForceResync }: { onForceResync: () => void }) {
  const { t } = useTranslation();
  const user = useSessionStore((s) => s.user);
  const isOnline = useSyncStore((s) => s.isOnline);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  const syncNow = useSyncStore((s) => s.syncNow);
  const syncing = useSyncStore((s) => s.syncing);
  const lastError = useSyncStore((s) => s.lastError);
  const itemErrors = useSyncStore((s) => s.itemErrors);
  // v1.20 (NCC#221): what the live channel is really doing. It said nothing
  // before, through months of a dead channel (limecore#24).
  const liveState = useRealtimeState();
  const summary = useSyncSummary();
  const lastSync = lastSyncedAt
    ? new Intl.DateTimeFormat(formatLocale(), { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' }).format(new Date(lastSyncedAt))
    : '—';
  return (
    <>
      <Group foot={user ? t('setx.forceResyncNote') : undefined}>
        <StatusRow icon={<RefreshCw size={22} />} title={t('setx.sync')} tone={summary.tone} value={summary.text} />
        {user && <StatusRow title={t('settings.liveUpdates')} tone={LIVE_TONE[liveState]} value={t(`settings.liveState.${liveState}`)} />}
        <StatusRow title={t('settings.offlineMode')} tone="ok" value={t('setx.alwaysOn')} />
        <Row title={t('settings.lastSync')} value={lastSync} mono />
        {lastError && (
          <p className="set-msg set-msg--alert" role="alert">
            {lastError}
          </p>
        )}
        {itemErrors.length > 0 && (
          <ul className="set-msg set-mono">
            {itemErrors.map((e, i) => (
              <li key={i} className="truncate">
                {e.entityType}: {e.message}
              </li>
            ))}
          </ul>
        )}
        {user && (
          <div className="set-actions">
            <button type="button" className="kit-btn kit-btn--primary" onClick={() => void syncNow()} disabled={!isOnline || syncing}>
              {syncing ? t('settings.syncing') : isOnline ? t('settings.syncNow') : t('settings.offline')}
            </button>
            <button type="button" className="kit-btn" onClick={onForceResync} disabled={!isOnline || syncing}>
              {t('settings.forceResync')}
            </button>
          </div>
        )}
      </Group>
    </>
  );
}

// ── Appearance and language ─────────────────────────────────────────────────

export function AppearancePage({ onLanguage }: { onLanguage: () => void }) {
  const { t, i18n } = useTranslation();
  const tier = useShellTier();
  const lang = ((i18n.language || 'en').split('-')[0] as Lang) ?? 'en';
  // v1.9 — text size. `autoScale` mirrors the tier default in index.css, so
  // the Auto swatch previews what Auto will actually give you here.
  const uiScale = useSettingsStore((s) => s.uiScale);
  const setUiScale = useSettingsStore((s) => s.setUiScale);
  const autoScale = tier === 'desktop' ? 1.2 : 1;
  return (
    <>
      {/* v1.15 (Item 13) — Rack is the first thing NCC put in Appearance. */}
      <Group label={t('setx.grpTheme')}>
        <div className="set-pad">
          <ThemePicker />
        </div>
      </Group>
      <Group>
        {/* Phone: a full-screen list, each name in its own script. Wider
            tiers: an anchored menu under the row. */}
        {tier === 'phone' ? (
          <Row title={t('settings.language')} value={<span lang={lang}>{LANGUAGE_NAMES[lang]}</span>} onClick={onLanguage} nav />
        ) : (
          <PickerRow
            title={t('settings.language')}
            value={lang}
            options={SUPPORTED_LANGS.map((c) => ({ value: c, label: LANGUAGE_NAMES[c], lang: c }))}
            onChange={(c) => void setLanguage(c)}
          />
        )}
      </Group>
      {/* v1.9 — text size. Each option previews itself at its own scale,
          because a row of identical labels reading "Larger" tells you
          nothing about what you are choosing. */}
      <Group
        label={t('settings.textSize')}
        foot={uiScale === 'auto' ? t('settings.textAutoSub', { pct: Math.round(autoScale * 100) }) : t('settings.textSizeSub')}
      >
        <div className="set-pad">
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('settings.textSize')}>
            {UI_SCALES.map((s) => {
              const active = uiScale === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => void setUiScale(s)}
                  aria-pressed={active}
                  className={`rounded-sm border px-2 py-2 flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active ? 'border-primary bg-primary/10 text-text' : 'border-border text-text-muted hover:bg-surface2'
                  }`}
                >
                  <span aria-hidden className="font-heading leading-none" style={{ fontSize: `${(s === 'auto' ? autoScale : Number(s)) * 0.875}rem` }}>
                    Aa
                  </span>
                  <span className="text-xs set-mono">{s === 'auto' ? t('settings.textAuto') : formatPercent(Math.round(Number(s) * 100), 0)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Group>
    </>
  );
}

export function LanguagePage({ onDone }: { onDone: () => void }) {
  const { i18n, t } = useTranslation();
  const lang = (i18n.language || 'en').split('-')[0];
  return (
    <Group>
      <div role="radiogroup" aria-label={t('settings.language')}>
        {SUPPORTED_LANGS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={c === lang}
            className="set-row"
            onClick={() => {
              void setLanguage(c);
              onDone();
            }}
          >
            <span className={'set-radio rounded-full' + (c === lang ? ' set-radio--on' : '')} aria-hidden="true" />
            <span className="set-text">
              <span className="set-title" lang={c}>
                {LANGUAGE_NAMES[c]}
              </span>
            </span>
          </button>
        ))}
      </div>
    </Group>
  );
}

// ── Privacy & AI ────────────────────────────────────────────────────────────

export function PrivacyPage() {
  const { t } = useTranslation();
  const user = useSessionStore((s) => s.user);
  const aiEnabled = useSettingsStore((s) => s.aiEnabled);
  const setAiEnabled = useSettingsStore((s) => s.setAiEnabled);
  const errorReports = useErrorReportsEnabled();
  const appOpens = useConsent('appOpens');
  return (
    <>
      {/* v1.22 (limecore#122): AI on the user's own Gemini key. The switch
          stays off until a key is set. */}
      <AiSection
        enabled={aiEnabled}
        onEnabled={setAiEnabled}
        toggle={(locked) => (
          <SwitchRow
            title={t('settings.aiFeatures')}
            sub={aiEnabled ? t('settings.aiFeaturesOnSub') : t('settings.aiFeaturesOffSub')}
            checked={aiEnabled}
            onChange={setAiEnabled}
            disabled={locked}
          />
        )}
      />
      {/* v1.16 (limecore#16) — off by default, accounts only; the note is
          the consent text the privacy policy (#50) relies on, so it stays
          visible under the switch rather than behind ⓘ. */}
      <Group label={t('setx.grpPrivacy')} foot={t('settings.errorReportsNote')}>
        <SwitchRow title={t('settings.errorReports')} sub={t('settings.errorReportsSub')} checked={errorReports} onChange={setErrorReportsEnabled} />
        {/* v1.21.1 (limecore#87) — the daily app-open record, opt-in per account. */}
        {user && (
          <SwitchRow
            title={t('settings.appOpens')}
            checked={appOpens}
            onChange={(v) => setConsent('appOpens', v)}
            info={{ title: t('settings.appOpens'), body: t('settings.appOpensNote') }}
          />
        )}
        <Row title={t('settings.privacyPolicy')} sub={t('settings.privacyPolicySub')} href="https://limecore.dev/privacy" />
      </Group>
    </>
  );
}

// ── Use NCC on your computer (v1.22, StudyDesk#260) ─────────────────────────
// The web app and the Windows app sign in to the same account and sync.
// Plain outbound links; the edition already in use is left out.

export function ComputerPage() {
  const { t } = useTranslation();
  const apps = computerAppsOffered();
  return (
    <Group foot={t('settings.computerSameAccount')}>
      {apps.web && <Row title={t('settings.computerWeb')} sub={t('settings.computerWebSub')} href={WEB_APP_URL} />}
      {apps.desktop && <Row title={t('settings.computerDesktop')} sub={t('settings.computerDesktopSub')} href={DESKTOP_DOWNLOAD_URL} />}
    </Group>
  );
}

// ── Help & feedback ─────────────────────────────────────────────────────────
// Ko-fi and Discord are plain outbound links: no SDK, no embed, nothing
// loaded from either site unless the user taps, and nothing here can gate the
// app. Feedback sits on this page, one tap from the top level (v1.13 moved it
// up for the same reason: a form nobody scrolls to tells you nothing).

export function HelpPage() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <>
      <Group label={t('settings.support')}>
        <Row icon={<Coffee size={22} />} title={t('settings.supportDev')} sub={t('settings.supportDevSub')} href="https://ko-fi.com/limecorestudio" />
        <Row icon={<MessageCircle size={22} />} title={t('settings.discord')} sub={t('settings.discordSub')} href="https://discord.gg/g8VuB4yXHY" />
      </Group>
      <Group label={t('settings.feedback')}>
        <Row
          icon={<MessageSquarePlus size={22} />}
          title={t('settings.feedbackSend')}
          onClick={() => {
            setNotice(null);
            setOpen(true);
          }}
          nav
        />
        {notice && (
          <p className="set-msg" role="status">
            {notice}
          </p>
        )}
      </Group>
      {open && (
        <FeedbackSheet
          onClose={() => setOpen(false)}
          onSent={(n) => {
            setOpen(false);
            setNotice(n);
          }}
        />
      )}
    </>
  );
}

// ── About ───────────────────────────────────────────────────────────────────

export function AboutPage() {
  const { t } = useTranslation();
  return (
    <>
      <Group>
        <Row title={t('settings.version')} value={pkg.version} mono />
        {IS_DESKTOP && <DesktopUpdateRow />}
        <Row title={t('settings.studio')} value="Limecore" />
      </Group>
      {Capacitor.getPlatform() === 'android' && <FdroidUpdateGroup />}
      <Group label={t('setx.grpDiagnostics')}>
        <Row title={t('settings.build')} value={t('settings.buildValue')} mono />
      </Group>
    </>
  );
}

// v1.15 (Item 12) — the Settings half of desktop updates. With nothing known
// yet, tapping re-asks GitHub (skipping the once-per-launch cache). Once a
// newer release is known it downloads it, then installs it; when the updater
// cannot take that release, it opens the release page instead.
function DesktopUpdateRow() {
  const { t } = useTranslation();
  const update = useDesktopUpdate();
  const { status, canInstall } = update;
  const pending = status === 'available' || status === 'downloading' || status === 'ready';
  const value =
    status === 'checking' ? t('settings.updateChecking')
    : status === 'downloading' ? t('settings.updateDownloading', { percent: update.percent })
    : status === 'ready' ? t('settings.updateRestart')
    : status === 'available' ? (canInstall ? t('settings.updateDownload') : t('settings.updateOpen'))
    : status === 'current' ? t('settings.updateCurrent')
    : status === 'error' ? t('settings.updateFailed')
    : t('settings.updateCheck');
  const busy = status === 'checking' || status === 'downloading';
  return (
    <Row
      icon={<Upload size={22} />}
      title={t('settings.updates')}
      sub={pending ? `v${update.latest}` : undefined}
      value={<StatusValue tone={pending ? 'warn' : status === 'error' ? 'danger' : 'muted'} value={value} />}
      onClick={busy ? undefined : pending ? runDesktopUpdateAction : () => checkForDesktopUpdate(true)}
    />
  );
}

// v1.16 (#48) — the switch the privacy policy promises (#50): off stops the
// once-a-day request to f-droid.org entirely, not merely the note. Android
// only, because it is the only build F-Droid ships. v1.21.1 (limecore#87):
// opt-in, per owner; off until answered yes.
function FdroidUpdateGroup() {
  const { t } = useTranslation();
  const enabled = useConsent('updateCheck');
  return (
    <Group foot={t('settings.fdroidCheckNote')}>
      <SwitchRow title={t('settings.fdroidCheck')} checked={enabled} onChange={setUpdateCheckEnabled} />
    </Group>
  );
}
