import { queueDeepLink } from './lib/deepLinks';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode, useSyncExternalStore } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { useAuthStore } from './store/useAuthStore';
import { APP_LOCK_APPLIES } from './lib/isDesktop';
import { useSessionStore } from './store/useSessionStore';
import { useSyncStore } from './store/useSyncStore';
import { seedIfEmpty } from './db/seed';
import { clearAllLocalData } from './db/database';
import { supabase, OAUTH_FAILED_EVENT } from './lib/supabase';
import { useTranslation } from 'react-i18next';
import { startLive, stopLive } from './lib/liveSync';
// v1.22 (limecore#126): the sync engine runs after the first frame, never
// before it, so it loads on first use instead of in the startup bundle.
const cloudSync = () => import('./lib/cloudSync');
import { setConsentOwner } from './lib/consentOwner';
import { useBraindumpStore } from './store/useBraindumpStore';
import { isGuestMode } from './lib/guestMode';
import { isRecoveryPending, subscribeRecovery } from './lib/passwordRecovery';
import { GUEST_ID, setAdoptionStatus, useAdoptionGate } from './lib/adoptionGate';
import { evaluateAdoption, evaluateGuestAdoption } from './lib/adoptionChoice';
import LockScreen from './screens/LockScreen';
import AppShell from './components/AppShell';
import { SheetBoundary } from './components/SheetBoundary';
import Dashboard from './screens/Dashboard';
import { onNotificationTap, scheduleWeeklyReview } from './lib/weeklyNotification';
import { onNotificationAction } from './lib/notifications';
import { installRatingHistory } from './lib/ratingHistory';
import { useTaskStore } from './store/useTaskStore';
import { useSettingsStore } from './store/useSettingsStore';
import { rearmHabitsWhenNotificationsOn } from './store/useHabitsStore';
import { useLifeProfileStore } from './store/useLifeProfileStore';
import { isOnboarded, setOnboarded, hydrateOnboardedFromCloud, markOnboardedCloud, untilSetupKnown } from './lib/onboarding';
import { desktop } from './lib/desktop';
import { checkForDesktopUpdate } from './lib/desktopUpdate';

// v1.17 (limecore#13): every screen a launch cannot open on is its own chunk,
// loaded the first time it is visited. The lock screen and the Dashboard stay
// in the entry chunk because one of them is the first thing almost every launch
// shows. v1.21 (NCC#245): Login joins Signup as a chunk (as in StudyDesk
// and LimeLog): only a signed-out launch shows it, and it loads from local
// assets in a frame. So do the once-only prompts, which decide for themselves
// whether to render and usually render nothing.
const Login = lazy(() => import('./screens/auth/Login'));
const SetPasswordScreen = lazy(() => import('./screens/auth/SetPasswordScreen').then((m) => ({ default: m.SetPasswordScreen })));
const ReferralPrompt = lazy(() => import('./components/ReferralPrompt'));
const NotificationsExplainerModal = lazy(() => import('./components/NotificationsExplainerModal'));
const Signup = lazy(() => import('./screens/auth/Signup'));
const Onboarding = lazy(() => import('./screens/Onboarding'));
const FinanceOverview = lazy(() => import('./screens/finance/FinanceOverview'));
const AddTransaction = lazy(() => import('./screens/finance/AddTransaction'));
const Portfolio = lazy(() => import('./screens/finance/Portfolio'));
const ManageBudgets = lazy(() => import('./screens/finance/ManageBudgets'));
const Recurring = lazy(() => import('./screens/finance/Recurring'));
const ImportTransactions = lazy(() => import('./screens/finance/ImportTransactions'));
const ManageHoldings = lazy(() => import('./screens/finance/ManageHoldings'));
const ManageLots = lazy(() => import('./screens/finance/ManageLots'));
const NetWorth = lazy(() => import('./screens/finance/NetWorth'));
const AccountDetail = lazy(() => import('./screens/finance/AccountDetail'));
const WhatIf = lazy(() => import('./screens/finance/WhatIf'));
const Watchlist = lazy(() => import('./screens/finance/Watchlist'));
const Insights = lazy(() => import('./screens/finance/Insights'));
const SavingsGoals = lazy(() => import('./screens/finance/SavingsGoals'));
const TasksOverview = lazy(() => import('./screens/tasks/TasksOverview'));
// v1.24 polish kit gallery: dev builds only (import.meta.env.DEV is false in
// production, so the route and its chunk are dropped from release builds).
const KitGallery = import.meta.env.DEV ? lazy(() => import('./dev/KitGallery')) : null;
const AddTask = lazy(() => import('./screens/tasks/AddTask'));
const HabitsOverview = lazy(() => import('./screens/habits/HabitsOverview'));
const AddHabit = lazy(() => import('./screens/habits/AddHabit'));
const Braindump = lazy(() => import('./screens/Braindump'));
const Life = lazy(() => import('./screens/Life'));
const WeeklyReview = lazy(() => import('./screens/WeeklyReview'));
const YearReview = lazy(() => import('./screens/YearReview'));
const Goals = lazy(() => import('./screens/Goals'));
const Settings = lazy(() => import('./screens/Settings'));
const LifeProfileSettings = lazy(() => import('./screens/LifeProfileSettings'));
// v1.18.1 — shown only when an account has data to answer for, so a chunk of
// its own too (local assets on native, so it loads offline).
// A failed load (web, network gone) shows Retry and Sign out on the same
// plain screen, never the app or the app-wide error screen (SheetBoundary).
const loadAdoptionPrompt = () => import('./components/AdoptionPrompt');

export default function App() {
  const unlocked = useAuthStore((s) => s.unlocked);
  const initAuth = useAuthStore((s) => s.init);
  const authReady = useAuthStore((s) => s.ready);
  const initSync = useSyncStore((s) => s.init);
  // limecore#147 — signed in by a password reset, new password not set yet. The
  // app treats that as signed out: nothing syncs or opens until it is.
  const recovering = useSyncExternalStore(subscribeRecovery, isRecoveryPending);
  const restored = useSessionStore((s) => s.session);
  const session = recovering ? null : restored;
  const sessionLoading = useSessionStore((s) => s.loading);
  const initSession = useSessionStore((s) => s.init);
  const syncNow = useSyncStore((s) => s.syncNow);
  const { t } = useTranslation();

  // Guest-mode flag — when true, App.tsx skips the auth gate even with no
  // Supabase session. Loaded once on mount, then re-evaluated whenever the
  // Login screen dispatches `nexus:guest-mode-changed` (after tap on
  // "Continue as guest"). Settings clears the flag when the user signs in.
  // `null` while the initial read is in flight — render the splash same as
  // the session-loading branch so we don't flash the Login screen for
  // returning guest-mode users.
  const [guestMode, setGuestModeState] = useState<boolean | null>(null);
  // v1.6 — first-run onboarding gate. `onboarded` flips when the wizard
  // finishes/skips; seeded from the local flag (or a pre-1.6 saved profile).
  const [onboarded, setOnboardedState] = useState<boolean>(() => isOnboarded());
  // The account whose answer to "is the setup needed?" is in, or has been waited
  // for long enough. Kept per account, not per session object: a token refresh
  // makes a new one, and used to start the setup over (NCC#592).
  const [setupKnownFor, setSetupKnownFor] = useState<string | null>(null);

  // v1.18.1 — account switch: the adoption choice comes first. Until the
  // account on screen has answered "Existing data found" (or has nothing to
  // answer), the app renders only the prompt and the hydration below does not
  // start. See lib/adoptionChoice.ts.
  const sessionUserId = session?.user?.id;
  const adoptionGate = useAdoptionGate();
  const adoptionClear =
    !!sessionUserId && adoptionGate.userId === sessionUserId && adoptionGate.status === 'clear';
  // Asked again when the device comes back online: a cloud answer that could
  // not be read offline may now say "ask".
  const [adoptionRecheck, setAdoptionRecheck] = useState(0);
  const [AdoptionPrompt, setAdoptionPrompt] = useState(() => lazy(loadAdoptionPrompt));
  const [promptFailed, setPromptFailed] = useState(false);
  useEffect(() => {
    const onOnline = () => setAdoptionRecheck((n) => n + 1);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);
  useEffect(() => {
    if (!sessionUserId) return;
    const uid = sessionUserId;
    let cancelled = false;
    if (useAdoptionGate.getState().userId !== uid) setAdoptionStatus(uid, 'checking');
    const current = () => !cancelled && useAdoptionGate.getState().userId === uid;
    void evaluateAdoption(uid, () => {
      if (current() && useAdoptionGate.getState().status === 'checking') setAdoptionStatus(uid, 'clear');
    })
      // A check that throws (the database) asks rather than opens.
      .catch(() => 'ask' as const)
      .then((status) => {
        if (!current()) return;
        // A re-check only ever brings the question up; it never takes it
        // away from an account that has not answered.
        if (status === 'ask' || useAdoptionGate.getState().status === 'checking') setAdoptionStatus(uid, status);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionUserId, adoptionRecheck]);

  // v1.19 (limecore#66): a guest over an account's kept data answers the same
  // question first (Keep as guest / Discard / back to sign-in). All local.
  const guestActive = !session && guestMode === true;
  const guestGateClear = adoptionGate.userId === GUEST_ID && adoptionGate.status === 'clear';
  useEffect(() => {
    if (!guestActive) return;
    let cancelled = false;
    if (useAdoptionGate.getState().userId !== GUEST_ID) setAdoptionStatus(GUEST_ID, 'checking');
    void evaluateGuestAdoption()
      .catch(() => 'ask' as const)
      .then((status) => {
        if (!cancelled && useAdoptionGate.getState().userId === GUEST_ID) setAdoptionStatus(GUEST_ID, status);
      });
    return () => {
      cancelled = true;
    };
  }, [guestActive]);

  useEffect(() => {
    (async () => {
      // Init session first — we need to know auth state before anything else.
      await initSession();

      // Read guest flag in parallel with session restore. Both inform the
      // gate logic below; we resolve to a final state once both are known.
      const guest = await isGuestMode();
      setGuestModeState(guest);
      // v1.18.1 (limecore#58): the PIN state is read before any data work, so
      // a failure in seeding or a store load can't keep it from being read.
      await initAuth();

      // One-time wipe of prior seeded sample data.
      if (localStorage.getItem('nexus.seeded.v1') && !localStorage.getItem('nexus.wiped.v1')) {
        await clearAllLocalData();
        localStorage.removeItem('nexus.seeded.v1');
        localStorage.setItem('nexus.wiped.v1', '1');
      }
      await seedIfEmpty();
      // v1.12 Item 10 - Braindump entries live in Dexie and are local, so this
      // load belongs in the mount bootstrap rather than in the session-gated
      // hydration block below. A guest captures ideas too, and without this
      // their dashboard card would read empty while their entries sat on disk.
      await useBraindumpStore.getState().load();
      initSync();
      // v1.2 — install the Insights rating-history observer. Runs once;
      // subsequent installs replace the same singleton observer. Must be
      // installed BEFORE any recomputeAll call so the very first batch
      // populates the history table + fires tier-change pushes correctly.
      installRatingHistory();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberate mount-only bootstrap sequence; store actions are stable Zustand references, re-running this on their identity would re-fire the whole app-init chain
  }, []);

  // Listen for guest-mode toggle events fired by Login.tsx and Settings.tsx.
  // The Preferences plugin doesn't emit changes natively, so we use a
  // CustomEvent contract on `window` to keep the gate reactive.
  useEffect(() => {
    const onGuestChange = () => {
      void (async () => {
        const guest = await isGuestMode();
        setGuestModeState(guest);
      })();
    };
    window.addEventListener('nexus:guest-mode-changed', onGuestChange);
    return () => window.removeEventListener('nexus:guest-mode-changed', onGuestChange);
  }, []);

  // Auto-sync when a session becomes available (sign-in or app reopen with
  // valid session) and the adoption question is answered. Keep also starts a
  // sync of its own; useSyncStore folds the two into one.
  //
  // The order that matters:
  //   1. Live sync opens. It only delivers changes from then on, so a change
  //      made while the rows below are on their way is not missed.
  //   2. What the first screens show is fetched into Dexie, all at once, and
  //      each store reloads as its rows arrive (lib/startPull.ts).
  //   3. The full sync, for everything else. It skips what 2 got cleanly.
  // v1.12 Item 0 — retention. Session-gated rather than mount-only: an open
  // recorded before the session is restored has no user to attribute it to and
  // would be skipped. The visibilitychange listener installed here covers the
  // commoner case — the app resumed from the background days later without the
  // process having died.
  // v1.21.1 (limecore#87): loaded on demand (startup budget); it is opt-in
  // and records nothing before this account's yes.
  useEffect(() => {
    if (!session) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import('./lib/appOpens').then((m) => {
      if (!cancelled) stop = m.watchAppOpens();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [session]);

  // v1.21.1 (limecore#87): opt-in answers are kept per owner (account or guest).
  const consentOwner = session?.user.id ?? null;
  useEffect(() => setConsentOwner(consentOwner), [consentOwner]);

  useEffect(() => {
    // v1.18.1 — nothing is pulled, loaded or armed for this account before it
    // has answered the adoption question (Keep and Discard work on the
    // device's data as it was, before any of this account's rows arrive).
    // Closing again (a re-check that asks) stops the realtime deltas too.
    if (!session || !adoptionClear) {
      stopLive();
      return;
    }
    const userId = session.user.id;
    let current = true;
    // Listening first, so a change made while these pull is not missed.
    // v1.2.1 — AUDIT-FSG-5: pass userId so per-table subscriptions can
    // scope to `user_id=eq.<uid>` on tables without a sharing surface.
    startLive(userId);
    // NCC#594: the two answers that decide whether the setup is needed go out
    // with the other fetches, and nothing but the setup waits for them.
    const profile = useLifeProfileStore.getState().load();
    // A yes from the account opens the app without waiting for the profile.
    const account = hydrateOnboardedFromCloud(userId).then((done) => {
      if (done && current) setOnboardedState(true);
    });
    void untilSetupKnown([account, profile], () => {
      if (!current) return;
      if (isOnboarded()) setOnboardedState(true);
      setSetupKnownFor(userId);
    });
    void (async () => {
      // NCC#525: what pulls cleanly here is left out of the sync at the end.
      const pulled = await (await import('./lib/startPull')).startPull(userId);
      await profile;
      (await cloudSync()).notePulled(userId, pulled);
    })()
      .catch((e) => console.warn('[app-init] start fetches failed:', e))
      // The full sync for everything else (push what is queued, pull money,
      // tasks and the rest).
      .then(() => syncNow());
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately narrowed to the user id: the `session` object is recreated on every token refresh, and re-running this hydration+sync chain on that churn (rather than on an actual user change) is the bug this narrowing prevents. syncNow is a stable Zustand action.
  }, [session?.user?.id, adoptionClear]);

  // OAuth deep-link handler: when Supabase redirects back via
  // com.limecore.nexus://login-callback?code=... after Google sign-in,
  // exchange the code for a session.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    // v1.22 (limecore#127): a launcher shortcut's route link, on a cold start
    // (the launch URL) or while running (appUrlOpen). AppShell opens it.
    void CapacitorApp.getLaunchUrl()
      .then((launch) => {
        if (launch?.url) queueDeepLink(launch.url);
      })
      .catch(() => {});
    const sub = CapacitorApp.addListener('appUrlOpen', async (event) => {
      if (queueDeepLink(event.url)) return;
      try {
        const url = event.url;
        if (!url.startsWith('com.limecore.nexus://login-callback')) return;
        // Extract the auth code from the URL.
        const qs = url.split('?')[1] ?? '';
        const params = new URLSearchParams(qs);
        const code = params.get('code');
        // v1.22 (NCC#263): a cancelled consent or a failed exchange is
        // reported to Login instead of leaving it waiting.
        const failed = !code || !!(await supabase.auth.exchangeCodeForSession(code)).error;
        if (failed) window.dispatchEvent(new Event(OAUTH_FAILED_EVENT));
      } finally {
        // Close the in-app browser (Chrome Custom Tab) once we're back.
        try {
          await Browser.close();
        } catch {
          /* not always open */
        }
      }
    });
    return () => {
      sub.then((s) => s.remove());
    };
  }, []);

  // v1.12.1 — the desktop equivalent of the deep-link handler above. The
  // Electron shell receives Supabase's redirect on a loopback listener and
  // hands the code over IPC; the exchange has to happen HERE because the PKCE
  // code verifier lives in this renderer's storage and nowhere else. Before
  // this, `OAUTH_REDIRECT_URL` was `nexus://app/` — un-allowlistable — so
  // Supabase bounced to the Site URL and took the app's own window with it.
  useEffect(() => {
    if (!desktop?.onCallback) return;
    return desktop.onCallback(({ code }) => {
      // v1.22 (NCC#263): an error callback (consent cancelled) or a failed
      // exchange (verifier gone, offline) used to be dropped, and Login kept
      // saying "finish signing in in your browser".
      const fail = () => window.dispatchEvent(new Event(OAUTH_FAILED_EVENT));
      if (!code) return fail();
      void supabase.auth
        .exchangeCodeForSession(code)
        .then(({ error }) => {
          if (error) fail();
        })
        .catch(fail);
    });
  }, []);

  // v1.15 (Item 12) — one release check per launch; a no-op off desktop.
  useEffect(() => {
    checkForDesktopUpdate();
  }, []);

  // 1. Wait for session restoration AND guest flag read before deciding.
  // guestMode === null means the Preferences read hasn't resolved yet —
  // render the splash same as session-loading to avoid flashing the Login
  // screen for returning guest-mode users on cold start.
  // Also the adoption prompt's fallback screen (3.25), hence the column.
  const screen = (content: ReactNode) => (
    <div className="min-h-full bg-bg text-text flex flex-col gap-2 p-4 items-center justify-center">{content}</div>
  );
  const splash = screen(<div className="text-text-muted text-xs uppercase tracking-wider">{t('common.loading')}</div>);
  if (sessionLoading || guestMode === null) return splash;

  if (recovering && restored) return <Suspense fallback={splash}><SetPasswordScreen /></Suspense>;

  // 2. No Supabase session AND not in guest mode → show auth screens.
  // Guest-mode users skip this gate and land directly in the app; their
  // Supabase-backed features (sync, SSO publishing, adoption prompt cloud
  // flag) all no-op gracefully when `session` is null.
  if (!session && !guestMode) {
    return (
      // Signup is a lazy chunk (limecore#13); it loads from local assets in a
      // frame or two, so nothing is shown meanwhile.
      <Suspense fallback={null}>
        <Routes>
          <Route path="/auth/login" element={<Login />} />
          <Route path="/auth/signup" element={<Signup />} />
          <Route path="*" element={<Navigate to="/auth/login" replace />} />
        </Routes>
      </Suspense>
    );
  }

  // 3. Session OK (or guest mode active) but device not unlocked → LockScreen.
  // PIN/biometric still gates a guest-mode session if the user has set one,
  // so the lock UX stays consistent regardless of cloud auth state.
  //
  // NOT ON DESKTOP. The app lock is a phone control: it answers "someone else
  // picked up my unlocked handset", and it pays for that with a PIN pad on
  // every cold start. A desktop machine already sits behind an OS session the
  // user logs into, so the second gate buys nothing and charges the same
  // price — and it charges it worse here, because the desktop window has no
  // biometric to fall back on, making the PIN the only way in and a forgotten
  // one a locked-out install. Removed for that build, not weakened for any
  // other.
  //
  // NOT ON WEB EITHER (2026-09-18, owner call): the same reasoning applies to
  // a browser tab. Android is the only build that keeps the lock.
  // v1.22 (NCC#263): once the app has been shown in this run, an auto-lock
  // covers it instead of replacing it. Replacing unmounted every screen, so a
  // half-filled Add Transaction was gone after the PIN. The shell stays
  // mounted underneath, hidden and inert (no focus, no clicks, not read out).
  // A cold start still shows LockScreen alone, before anything is mounted.
  const lockOverlay = !unlocked && APP_LOCK_APPLIES && authReady && shellShownThisRun;
  if (!unlocked && APP_LOCK_APPLIES && !lockOverlay) {
    // v1.18.1 (limecore#58): until the stored PIN state is read, hasPin is
    // its default (false) and LockScreen would open in "set a PIN" mode.
    if (!authReady) {
      return (
        <div className="min-h-full bg-bg text-text flex items-center justify-center">
          <div className="text-text-muted text-xs uppercase tracking-wider">{t('common.loading')}</div>
        </div>
      );
    }
    return <LockScreen />;
  }

  // 3.25 v1.18.1 — account switch: the adoption choice comes first. A signed-in
  // account sees the prompt alone, or the splash while that is being worked
  // out, until it has answered. No screen, widget or notification bridge is
  // mounted behind it.
  if ((session && !adoptionClear) || (guestActive && !guestGateClear)) {
    const gateId = session ? session.user.id : GUEST_ID;
    if (adoptionGate.userId !== gateId || adoptionGate.status !== 'ask') return splash;
    if (promptFailed) {
      return screen(
        <>
          <button
            className="btn"
            onClick={() => (setAdoptionPrompt(() => lazy(loadAdoptionPrompt)), setPromptFailed(false))}
          >
            {t('common.retry')}
          </button>
          <button
            className="btn-ghost"
            onClick={() => void useSessionStore.getState().signOut().finally(() => window.location.reload())}
          >
            {t('settings.signOut')}
          </button>
        </>,
      );
    }
    return (
      <SheetBoundary onFail={() => setPromptFailed(true)}>
        <Suspense fallback={splash}>
          <AdoptionPrompt />
        </Suspense>
      </SheetBoundary>
    );
  }

  // 3.5 First-run setup, once, on a device and account that have not done it.
  // A signed-in user waits on the loading screen until the account has answered,
  // so a new one never sees the empty app first (NCC#594) and a returning one
  // never sees the setup. A guest has no account to ask. isOnboarded() is read
  // here as well: the profile that just arrived counts as done.
  if (!onboarded && !isOnboarded()) {
    if (session && setupKnownFor !== session.user.id) return splash;
    return (
      <Suspense fallback={splash}>
        <Onboarding
          onDone={() => {
            setOnboarded();
            void markOnboardedCloud();
            setOnboardedState(true);
          }}
        />
      </Suspense>
    );
  }

  // 4. Fully authenticated. Render the app.
  return (
    <>
      <MarkShellShown />
      {lockOverlay && (
        <div className="fixed inset-0 z-[1000] bg-bg overflow-auto">
          <LockScreen />
        </div>
      )}
      <div className="contents" inert={lockOverlay || undefined} aria-hidden={lockOverlay || undefined} style={lockOverlay ? { visibility: 'hidden' } : undefined}>
      {/* Item 8 — asks once per account, inside the account-age window only.
          Non-blocking by design; see the component. */}
      <Suspense fallback={null}>
        <ReferralPrompt />
      </Suspense>
      {/* First-launch (post-upgrade) explainer for notifications. Renders
          nothing once the user has dismissed it once via either path
          ("Enable Notifications" or "Not Now"). Native-only — see the
          component for the rationale. */}
      <Suspense fallback={null}>
        <NotificationsExplainerModal />
      </Suspense>
      <NotificationBridge />
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/finance" element={<FinanceOverview />} />
          <Route path="/finance/add" element={<AddTransaction />} />
          <Route path="/finance/portfolio" element={<Portfolio />} />
          <Route path="/finance/portfolio/manage" element={<ManageHoldings />} />
          <Route path="/finance/portfolio/lots/:id" element={<ManageLots />} />
          <Route path="/finance/portfolio/watchlist" element={<Watchlist />} />
          <Route path="/finance/insights" element={<Insights />} />
          <Route path="/finance/savings" element={<SavingsGoals />} />
          <Route path="/finance/networth" element={<NetWorth />} />
          {/* v1.2 follow-up — CTO Account refactor. Per-account statement
              view: derived running balance + transaction history. */}
          <Route path="/finance/account/:id" element={<AccountDetail />} />
          <Route path="/finance/whatif" element={<WhatIf />} />
          <Route path="/finance/budgets" element={<ManageBudgets />} />
          {/* v1.19 — NCC#202 recurring rules. */}
          <Route path="/finance/recurring" element={<Recurring />} />
          {/* v1.9 Item 14b #4 — CSV import/export. */}
          <Route path="/finance/import" element={<ImportTransactions />} />
          <Route path="/tasks" element={<TasksOverview />} />
          {/* v1.12 Item 10 - Braindump quick capture. */}
          <Route path="/braindump" element={<Braindump />} />
          <Route path="/tasks/add" element={<AddTask />} />
          <Route path="/habits" element={<HabitsOverview />} />
          <Route path="/habits/add" element={<AddHabit />} />
          <Route path="/life" element={<Life />} />
          <Route path="/review" element={<WeeklyReview />} />
          <Route path="/review/year" element={<YearReview />} />
          <Route path="/goals" element={<Goals />} />
          {KitGallery && <Route path="/dev/kit" element={<KitGallery />} />}
          <Route path="/settings/life-profile" element={<LifeProfileSettings />} />
          {/* v1.24 (NCC#423): one subpage per settings group. One route, so
              the list-detail panes stay mounted as the subpage changes. */}
          <Route path="/settings/:page?" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      </div>
    </>
  );
}

/** v1.22 (NCC#263): whether the app shell has rendered in this run. Module
 *  state, not React state: it only ever turns true, and it decides whether a
 *  lock covers the shell or replaces it. */
let shellShownThisRun = false;
function MarkShellShown() {
  useEffect(() => {
    shellShownThisRun = true;
  }, []);
  return null;
}

/**
 * Mounts inside the Router so it can `useNavigate()` to route on notification
 * taps. Also re-schedules the Sunday Weekly Review push on every app start
 * if the user has the toggle enabled — Android may drop alarms after reboot
 * or doze, so re-issuing the schedule each session is cheap insurance.
 */
function NotificationBridge() {
  const navigate = useNavigate();
  const weeklyReminder = useSettingsStore((s) => s.weeklyReminder);
  const notificationsOn = useSettingsStore((s) => s.notifMasterEnabled);
  const audience = useSessionStore((s) => s.user?.id ?? null);
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const loadSettings = useSettingsStore((s) => s.load);

  // Settings need to be loaded before we can decide whether to schedule.
  useEffect(() => {
    if (!settingsLoaded) void loadSettings();
  }, [settingsLoaded, loadSettings]);

  useEffect(() => {
    if (!settingsLoaded) return;
    if (weeklyReminder && notificationsOn) {
      void scheduleWeeklyReview();
    }
    // 2.0.1: also when notifications come back on and after signing in again;
    // both had cancelled it until the next app start.
  }, [settingsLoaded, weeklyReminder, notificationsOn, audience]);

  // v1.18.1 (NCC#151): re-arm habit reminders once settings and habits are
  // loaded with notifications on, and each time the master switch turns back
  // on. A store subscription with its own edge check, so it acts on those
  // transitions only, not on renders.
  useEffect(() => rearmHabitsWhenNotificationsOn(), []);

  // v1.18.1 (NCC#143): subscribed ONCE. `navigate` changes identity with
  // the route (React Router 7, HashRouter), and every re-subscription drained
  // the native buffer again, replaying an old tap or "Mark done". The
  // handlers read the current navigate through a ref instead.
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    let unsub: () => void = () => {};
    let cancelled = false;
    onNotificationTap((route) => navigateRef.current(route)).then((u) => {
      if (cancelled) u();
      else unsub = u;
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Action-button taps. Each action ID maps to a different side-effect:
  //   'done'  → mark a task complete (extra.taskId)
  //   'view'  → open a target route (e.g. /finance/budgets with cat id)
  //   future actions add a case here. Unknown IDs are silently dropped.
  // The notification is auto-dismissed by NotificationActionReceiver
  // before this fires, so no manual cancel is needed. Actions taken while
  // NCC was closed are queued natively and handed over here in order, each
  // once (NCC#169).
  useEffect(() => {
    let unsub: () => void = () => {};
    let cancelled = false;
    onNotificationAction((payload) => {
      const { actionId, route, extra } = payload;
      if (actionId === 'done' && extra && typeof extra.taskId === 'string') {
        // setComplete handles its own persistence.
        // v1.18.1 (NCC#143): set, not toggle. The same "Mark done" can arrive
        // twice (live, then from the native buffer), and a toggle undid it.
        // v1.18.1 (NCC#169): returned, so a drain of several queued actions
        // applies them one after another and acknowledges them once written.
        return useTaskStore.getState().setComplete(extra.taskId, true);
      }
      if (actionId === 'view' && route) {
        navigateRef.current(route);
        return;
      }
      // Unknown actionId — log so we notice if a new scheduler ships an
      // action ID without a corresponding handler.
      console.warn('[notifications] unhandled action', actionId);
    }).then((u) => {
      if (cancelled) u();
      else unsub = u;
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  return null;
}
