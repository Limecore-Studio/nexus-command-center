// v1.24 (NCC#423) — Settings, restructured (design pass 2, NCC Settings and
// Desktop Grades & Settings). The phone drills in: a top-level list of
// groups (account card, then You / Data / More), each row opening its
// subpage at /settings/<page>. Tablet and desktop split into list and
// detail: the list stays, the open group is selected, and its subpage fills
// the right pane under its own title. This replaces the one long column of
// fifteen sections; the controls are the same, regrouped.

import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Activity, Bell, ChartCandlestick, Database, Info, KeyRound, LifeBuoy, Monitor, Palette, RefreshCw, Sparkles } from 'lucide-react';
import pkg from '../../package.json';
import { useConfirm } from '../components/ConfirmDialog';
import { ListDetail, PageHeader } from '../components/kit/Layout';
import { LANGUAGE_NAMES, type Lang } from '../i18n';
import { usesGoogleSignIn } from '../lib/authProviders';
import { computerAppsOffered } from '../lib/computerApps';
import { APP_LOCK_APPLIES } from '../lib/isDesktop';
import { useActiveTheme } from '../lib/theme';
import { useShellTier } from '../lib/useShell';
import { getApiKey } from '../api/keys';
import { formatPercent } from '../utils/formatters';
import { useAuthStore } from '../store/useAuthStore';
import { useLifeProfileStore } from '../store/useLifeProfileStore';
import { useSessionStore, userDisplayName, userInitials } from '../store/useSessionStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useSyncStore } from '../store/useSyncStore';
import AccountPage from './settings/AccountPage';
import MarketsPage from './settings/MarketsPage';
import NotificationsSection from './settings/NotificationsSection';
import YourDataSection from './settings/YourDataSection';
import { AboutPage, AppearancePage, ComputerPage, HelpPage, LanguagePage, PrivacyPage, SyncPage } from './settings/pages';
import { leaveGuestMode, useSyncSummary } from './settings/status';
import { Group, Row, StatusValue } from './settings/rows';
import '../i18n/lazy/settingsNav'; // setx.* (loaded with this screen)
import '../i18n/lazy/dataRights'; // settings.yourData, deleteAccount…

const PAGES = ['account', 'notifications', 'appearance', 'language', 'markets', 'sync', 'privacy', 'data', 'computer', 'help', 'about'] as const;
type PageId = (typeof PAGES)[number];
const isPage = (p: string | undefined): p is PageId => !!p && (PAGES as readonly string[]).includes(p);
/** A page that lives under another one in the list. */
const PARENT: Partial<Record<PageId, PageId>> = { language: 'appearance' };
const ICON = 22;

export default function Settings() {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const location = useLocation();
  const tier = useShellTier();
  const wide = tier !== 'phone';
  const params = useParams<{ page?: string }>();
  const user = useSessionStore((s) => s.user);
  const refreshPending = useSyncStore((s) => s.refreshPending);
  const syncNow = useSyncStore((s) => s.syncNow);
  const computer = computerAppsOffered();
  const offered = (p: PageId) => p !== 'computer' || computer.web || computer.desktop;

  // v1.22 (StudyDesk#260): the Dashboard note used to open this screen at the
  // computer section; it now opens /settings/computer, and an old link that
  // still says scrollTo lands on the same page.
  const legacy = (location.state as { scrollTo?: string } | null)?.scrollTo;
  const asked = isPage(params.page) ? params.page : legacy === 'computer' ? 'computer' : undefined;
  const page: PageId | null = asked && offered(asked) ? asked : wide ? 'account' : null;
  // The language list is a phone page; the wider tiers pick from a menu on
  // Appearance, so a /settings/language link opens Appearance there.
  const shown: PageId | null = wide && page === 'language' ? 'appearance' : page;

  useEffect(() => {
    void refreshPending();
  }, [refreshPending]);

  const open = (p: PageId) => navigate(`/settings/${p}`, wide ? { replace: true } : { state: { fromList: true } });
  const fromList = (location.state as { fromList?: boolean } | null)?.fromList;
  const back = () => {
    if (fromList) navigate(-1);
    else navigate(shown && PARENT[shown] ? `/settings/${PARENT[shown]}` : '/settings', { replace: true });
  };
  const leave = () => {
    // React Router keeps the history index; with nothing behind this screen
    // (a cold deep link), back goes Home rather than out of the app.
    if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1);
    else navigate('/', { replace: true });
  };

  const onForceResync = async () => {
    if (!user) return;
    if (!(await confirm({ message: t('settings.forceResyncConfirm'), confirmLabel: t('common.resync'), destructive: false }))) return;
    // v1.22 (NCC#261): only rows the server has never had; see resyncLocalData.
    // If the ids cannot be read, nothing is queued; the sync below still runs
    // and reports the connection problem.
    const { resyncLocalData } = await import('../lib/cloudSync');
    await resyncLocalData(user.id).catch((e) => console.warn('[sync] force re-sync:', (e as Error).message));
    await refreshPending();
    await syncNow();
  };

  const accountTitle = APP_LOCK_APPLIES ? t('setx.accountSecurity') : t('settings.account');
  const titles: Record<PageId, string> = {
    account: accountTitle,
    notifications: t('settings.notifications'),
    appearance: t('settings.appearance'),
    language: t('settings.language'),
    markets: t('setx.markets'),
    sync: t('setx.sync'),
    privacy: t('settings.privacy'),
    data: t('settings.yourData'),
    computer: t('settings.computerTitle'),
    help: t('setx.help'),
    about: t('settings.about'),
  };
  const body = (p: PageId): ReactNode => {
    switch (p) {
      case 'account': return <AccountPage />;
      case 'notifications': return <NotificationsSection />;
      case 'appearance': return <AppearancePage onLanguage={() => open('language')} />;
      case 'language': return <LanguagePage onDone={back} />;
      case 'markets': return <MarketsPage />;
      case 'sync': return <SyncPage onForceResync={() => void onForceResync()} />;
      case 'privacy': return <PrivacyPage />;
      case 'data': return <YourDataSection />;
      case 'computer': return <ComputerPage />;
      case 'help': return <HelpPage />;
      case 'about': return <AboutPage />;
    }
  };

  const list = <TopList current={wide ? (shown && (PARENT[shown] ?? shown)) : null} onOpen={open} accountTitle={accountTitle} computer={offered('computer')} />;

  if (!wide) {
    return shown ? (
      <>
        <PageHeader title={titles[shown]} back={{ onClick: back }} />
        <div className="set-page">{body(shown)}</div>
      </>
    ) : (
      <>
        <PageHeader title={t('settings.title')} back={{ onClick: leave }} />
        {list}
      </>
    );
  }
  return (
    <>
      <PageHeader title={t('settings.title')} />
      <ListDetail
        tier={tier}
        listWidth={tier === 'desktop' ? 380 : 340}
        list={list}
        detail={
          shown && (
            <div className="set-detail" key={shown}>
              <h2 className="set-detail-title">{titles[shown]}</h2>
              <div className="set-page">{body(shown)}</div>
            </div>
          )
        }
      />
    </>
  );
}

/** Up/Down moves through the list rows (desktop pattern); Enter opens. */
function listKeys(e: KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('button.set-row')];
  const i = rows.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
}

function TopList({
  current,
  onOpen,
  accountTitle,
  computer,
}: {
  current: PageId | null;
  onOpen: (p: PageId) => void;
  accountTitle: string;
  computer: boolean;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const biometric = useAuthStore((s) => s.biometricEnabled);
  const autoLock = useAuthStore((s) => s.autoLockMinutes);
  const s = useSettingsStore();
  const theme = useActiveTheme();
  const lifeProfile = useLifeProfileStore((st) => st.profile);
  const sync = useSyncSummary();
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([getApiKey('finnhub'), getApiKey('finnhub2')])
      .then(([a, b]) => live && setHasKey(!!(a || b)))
      .catch(() => live && setHasKey(false));
    return () => {
      live = false;
    };
  }, []);

  const lang = (i18n.language || 'en').split('-')[0] as Lang;
  const alerts = [
    s.weeklyReminder,
    s.notifTasksEnabled,
    s.notifBudgetsEnabled,
    s.notifPortfolioEodEnabled,
    s.notifNewsEnabled,
    s.notifMacroKeywordsEnabled,
    s.notifWatchlistEnabled,
  ];
  const join = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
  const accountValue = APP_LOCK_APPLIES
    ? join(biometric ? t('settings.biometricUnlock') : t('setx.pinOnly'), t('setx.autoLockN', { n: autoLock }))
    : user
      ? t('setx.signedIn')
      : t('settings.guestStatus');
  const row = (p: PageId, icon: ReactNode, title: string, value?: ReactNode) => (
    <Row icon={icon} title={title} value={value} stacked nav current={current === p} onClick={() => onOpen(p)} />
  );

  return (
    <div className="set-page" onKeyDown={listKeys}>
      <AccountCard />
      <Group label={t('setx.grpYou')}>
        {row('account', <KeyRound size={ICON} />, accountTitle, accountValue)}
        {row(
          'notifications',
          <Bell size={ICON} />,
          t('settings.notifications'),
          s.notifMasterEnabled ? t('setx.notifOn', { on: alerts.filter(Boolean).length, total: alerts.length }) : t('setx.notifOff'),
        )}
        {row(
          'appearance',
          <Palette size={ICON} />,
          t('settings.appearance'),
          join(
            t(`settings.themeName.${theme}`),
            LANGUAGE_NAMES[lang] ?? LANGUAGE_NAMES.en,
            s.uiScale === 'auto' ? t('settings.textAuto') : formatPercent(Math.round(Number(s.uiScale) * 100), 0),
          ),
        )}
        <Row
          icon={<Activity size={ICON} />}
          title={t('settings.lifeProfile')}
          value={t(`lifeProfile.${lifeProfile.preset}`)}
          stacked
          nav
          onClick={() => navigate('/settings/life-profile')}
        />
      </Group>
      <Group label={t('setx.grpData')}>
        {row(
          'markets',
          <ChartCandlestick size={ICON} />,
          t('setx.markets'),
          hasKey === null ? s.baseCurrency : join(s.baseCurrency, hasKey ? FINNHUB : t('setx.noKey')),
        )}
        {row('sync', <RefreshCw size={ICON} />, t('setx.sync'), <StatusValue tone={sync.tone} value={sync.text} />)}
        {row('privacy', <Sparkles size={ICON} />, t('settings.privacy'), s.aiEnabled ? t('setx.aiOn') : t('setx.aiOff'))}
        {row('data', <Database size={ICON} />, t('settings.yourData'), t('setx.dataSum'))}
      </Group>
      <Group label={t('setx.grpMore')}>
        {computer && row('computer', <Monitor size={ICON} />, t('settings.computerTitle'))}
        {row('help', <LifeBuoy size={ICON} />, t('setx.help'), t('setx.helpSum'))}
        {row('about', <Info size={ICON} />, t('settings.about'), join(t('settings.version'), pkg.version))}
      </Group>
    </div>
  );
}

const FINNHUB = 'Finnhub';

/** Initials, name, email and how this account signs in; for a guest, the way in. */
function AccountCard() {
  const { t } = useTranslation();
  const user = useSessionStore((s) => s.user);
  if (!user) {
    return (
      <Group foot={t('settings.guestBlurb')}>
        <div className="set-acct">
          <span className="set-avatar rounded-full" aria-hidden="true">
            {userInitials(null)}
          </span>
          <span className="set-text">
            <span className="set-acct-name">{t('settings.guestStatus')}</span>
          </span>
          <button type="button" className="kit-btn kit-btn--primary" onClick={() => void leaveGuestMode()}>
            {t('settings.signIn')}
          </button>
        </div>
      </Group>
    );
  }
  const name = userDisplayName(user);
  return (
    <Group>
      <div className="set-acct">
        <span className="set-avatar rounded-full" aria-hidden="true">
          {userInitials(user)}
        </span>
        <span className="set-text">
          {name && <span className="set-acct-name">{name}</span>}
          <span className="set-sub set-mono set-email">{user.email}</span>
          <span className="set-tag">{usesGoogleSignIn(user) ? t('setx.tagGoogle') : t('setx.tagEmail')}</span>
        </span>
      </div>
    </Group>
  );
}
