import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useUndoStore } from '../store/useUndoStore';
import { DEEP_LINK_EVENT, takeDeepLink } from '../lib/deepLinks';
import { useSessionStore } from '../store/useSessionStore';
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import BottomTabBar from './BottomTabBar';
import SideNav from './SideNav';
import OfflineBanner from './OfflineBanner';
import { useShellTier, useSidebarRail } from '../lib/useShell';
import QuickLogFAB from './QuickLogFAB';
import PageTransition from './ui/PageTransition';
import { useFinanceStore } from '../store/useFinanceStore';
import { useStudiesStore } from '../store/useStudiesStore';
import { useFitnessStore } from '../store/useFitnessStore';
import { useTaskStore } from '../store/useTaskStore';
import { useGoalsStore } from '../store/useGoalsStore';
import { useSyncStore } from '../store/useSyncStore';
import { useAuthStore } from '../store/useAuthStore';
import { APP_LOCK_APPLIES } from '../lib/isDesktop';
import { useSettingsStore } from '../store/useSettingsStore';
import { useTemplatesStore } from '../store/useTemplatesStore';
import { useInsightsStore } from '../store/useInsightsStore';
import { useSavingsGoalsStore } from '../store/useSavingsGoalsStore';
import { useHabitsStore } from '../store/useHabitsStore';

// v1.21 (NCC#245): once-only notes, usually rendering nothing, load as
// chunks after the first frame instead of in the startup bundle.
const PolicyUpdatedNote = lazy(() => import('./PolicyUpdatedNote'));
// v1.23 (limecore#136): renders nothing without a signed-in account.
const PendingDeletionBanner = lazy(() => import('./PendingDeletionBanner'));
const FdroidUpdateNote = lazy(() => import('./FdroidUpdateNote'));

// v1.19 (NCC#202): the recurring engine loads on demand, outside the startup
// bundle.
const recurringStore = () => import('../store/useRecurringStore').then((m) => m.useRecurringStore.getState());
import { checkBudgetThresholds } from '../lib/budgetAlerts';
import { useTextEntryFocus } from '../lib/textEntryFocus';
import { QUICK_LOG_EVENT, hasQuickLog, quickLogTabFor } from '../lib/quickLogTab';
import { handleBack, useOverlayOpen } from './kit/overlayStore';

// v1.18.1 (NCC#173) — the two quick-entry sheets open only on a tap or a
// shortcut, so they are lazy chunks like the screens, kept out of the startup
// JS that every cold start parses. Each mounts (closed) two seconds after
// start, or at its first open if that comes sooner, and then stays mounted
// (its close animation and per-open refresh need that). Quick Add is
// desktop-only, so it is fetched only there.
const loadQuickLog = () => import('./QuickLogBottomSheet');
const loadQuickAdd = () => import('./QuickAddOverlay');

/** A sheet whose chunk failed to load (web, network gone) renders nothing and
 *  reports it, instead of reaching the app-wide error screen; the parent then
 *  unmounts it and makes a fresh lazy() so the next open tries again (React
 *  caches a rejected lazy import). v1.18.1 — App.tsx wraps the adoption
 *  prompt in it the same way. */
export class SheetBoundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// How long the app needs to have been backgrounded before a foreground
// transition counts as a "resume" worth re-fetching live data for. 20 min
// is the user-configured value: short enough to keep numbers fresh after a
// real context switch, long enough that flipping between this and another
// app doesn't burn the Finnhub free-tier quota on every tab-out.
const RESUME_REFRESH_THRESHOLD_MS = 20 * 60 * 1000;

// v1.20 (limecore#71): almost every launch never shows it.
const ReportPromptCard = lazy(() => import('./ReportPromptCard'));
const ConsentPromptCard = lazy(() => import('./ConsentPromptCard'));
// v1.22 (NCC#293): loaded only while a delete waits for its undo window.
const UndoBar = lazy(() => import('./UndoBar'));

export default function AppShell() {
  const signedIn = useSessionStore((s) => !!s.session);
  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickLogMounted, setQuickLogMounted] = useState(false);
  const [quickLogTab, setQuickLogTab] = useState<'expense' | 'task'>('expense');
  const [quickAddMounted, setQuickAddMounted] = useState(false);
  const [QuickLogBottomSheet, setQuickLogSheet] = useState(() => lazy(loadQuickLog));
  const undoPending = useUndoStore((s) => s.pending !== null);
  // v1.24 (NCC#437): Android Back. Any listener replaces Capacitor's default,
  // so this one does it all: close the topmost kit overlay (the confirm dialog
  // first, a dirty form asks before it goes), else history back, else exit.
  // While the lock screen covers the shell, Back does what it always did and
  // leaves the overlays under it alone. (AdoptionPrompt and a cold-start lock
  // render instead of the shell, so this listener isn't there for them.)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const sub = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      const locked = APP_LOCK_APPLIES && !useAuthStore.getState().unlocked;
      const nav = { canGoBack, back: () => window.history.back(), exit: () => void CapacitorApp.exitApp() };
      if (locked) {
        if (canGoBack) nav.back();
        else nav.exit();
        return;
      }
      handleBack(nav);
    });
    return () => {
      void sub.then((h) => h.remove());
    };
  }, []);

  // v1.22 (limecore#127): a launcher shortcut's link (lib/deepLinks), waiting
  // from before the shell mounted (cold start, sign-in) or arriving now.
  const navigateTo = useNavigate();
  useEffect(() => {
    const open = () => {
      const target = takeDeepLink();
      if (!target) return;
      if (target.kind === 'quickLog') {
        setQuickLogMounted(true);
        setQuickLogOpen(true);
      } else {
        // NCC#349: a shortcut to a screen lands on that screen, not under a
        // Quick Log sheet left open by an earlier link.
        setQuickLogOpen(false);
        navigateTo(target.path);
      }
    };
    open();
    window.addEventListener(DEEP_LINK_EVENT, open);
    return () => window.removeEventListener(DEEP_LINK_EVENT, open);
  }, [navigateTo]);
  const [QuickAddOverlay, setQuickAddSheet] = useState(() => lazy(loadQuickAdd));
  const location = useLocation();
  // v1.24 (NCC#423): list-detail needs list 340 + detail ≥ 480 on a tablet,
  // more than the 768 px column the other tablet screens use.
  // v1.24 (E8): Life is two columns from 769 px, so it gets the wide column too.
  const wideTablet = (location.pathname.startsWith('/settings') && !location.pathname.startsWith('/settings/life-profile')) || location.pathname === '/life';
  // v1.9 Item 14, Phase 1 — desktop shell. Above 769px the bottom tab bar is
  // replaced by a persistent SideNav and the content column widens.
  const tier = useShellTier();
  const [rail, toggleRail] = useSidebarRail(tier);
  const isPhone = tier === 'phone';
  // Mounted closed shortly after start, so the first open slides in like the
  // rest (a sheet mounted already open skips its CSS transition). A tap before
  // then mounts it open. Not while offline: on the web the chunk would fail.
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (!navigator.onLine) return;
      setQuickLogMounted(true);
      if (tier === 'desktop') setQuickAddMounted(true);
    }, 2000);
    return () => window.clearTimeout(id);
  }, [tier]);
  const loadFinance = useFinanceStore((s) => s.load);
  const loadStudies = useStudiesStore((s) => s.load);
  const loadFitness = useFitnessStore((s) => s.load);
  const loadTasks = useTaskStore((s) => s.load);
  const loadGoals = useGoalsStore((s) => s.load);
  const loadSavingsGoals = useSavingsGoalsStore((s) => s.load);
  // v1.2 follow-up — BUG-5. Run once after savings + settings have loaded
  // to migrate the legacy `useSettingsStore.savingsBufferAmount` into the
  // new pinned Emergency Buffer goal. Idempotent — short-circuits if the
  // buffer goal already exists.
  const ensureBufferGoal = useSavingsGoalsStore((s) => s.ensureBufferGoal);
  const loadHabits = useHabitsStore((s) => s.load);
  const loadSettings = useSettingsStore((s) => s.load);
  const refreshPending = useSyncStore((s) => s.refreshPending);
  const refreshTemplates = useTemplatesStore((s) => s.refresh);
  const refreshPortfolio = useFinanceStore((s) => s.refreshPortfolio);
  const holdingsCount = useFinanceStore((s) => s.holdings.length);
  const watchlistCount = useFinanceStore((s) => s.watchlist.length);
  const recomputeInsights = useInsightsStore((s) => s.recomputeAll);
  // v1.2 — Fundamental sweep runs on a weekly cadence; we kick it from the
  // same cold-start path the technical sweep uses. The store's own tier
  // guard short-circuits when the weekly window hasn't elapsed.
  const recomputeFundamentals = useInsightsStore((s) => s.recomputeFundamentalsAll);
  // v1.2 follow-up — BUG-9. Hydrate persisted Insights ratings from disk
  // BEFORE the cold-start refresh effect kicks the recompute pipelines.
  // Without this, the tier-sweep guard correctly short-circuits "still
  // fresh, skip" but the in-memory ratings map is empty → blank pills
  // until the daily/weekly window opens or the user manually refreshes.
  const hydrateInsights = useInsightsStore((s) => s.hydrate);
  const bumpActivity = useAuthStore((s) => s.bumpActivity);
  const lock = useAuthStore((s) => s.lock);
  const autoLockMin = useAuthStore((s) => s.autoLockMinutes);
  const lastActivity = useAuthStore((s) => s.lastActivity);
  const didColdStartRefreshRef = useRef(false);

  // v1.19 (NCC#202): a market-price recurring buy with no price loaded waits;
  // try again when prices arrive.
  const stockQuotes = useFinanceStore((s) => s.stockQuotes);
  const cryptoPrices = useFinanceStore((s) => s.cryptoPrices);
  useEffect(() => {
    if (!stockQuotes.length && !cryptoPrices) return;
    void recurringStore().then((s) => {
      if (s.rules.some((r) => r.waitingSince && !r.pausedAt)) void s.materialize();
    });
  }, [stockQuotes, cryptoPrices]);

  useEffect(() => {
    // Module stores load first; templates depend on their Dexie tables, so
    // we kick off templates AFTER the store loads resolve. The detection
    // reads tables directly (not via the stores), so technically it would
    // work without awaiting — but waiting avoids racing the seed routine
    // on first launch and gives detection consistent data to chew on.
    (async () => {
      await Promise.all([
        loadSettings(),
        loadFinance(),
        loadStudies(),
        loadFitness(),
        loadTasks(),
        loadGoals(),
        // v1.2 — pre-load savings goals so the Finance overview entry chip
        // can show counts (or future "you have N goals on track" widget)
        // without waiting for the user to visit the Savings screen.
        loadSavingsGoals(),
        // v1.2 — pre-load habits so the Dashboard's completion-rings strip
        // renders synchronously on first paint. load() also re-arms all
        // active habits' reminders on cold start.
        loadHabits(),
        // v1.2 follow-up — BUG-9. Hydrate persisted Insights ratings before
        // the cold-start refresh effect runs. By the time the second
        // useEffect (gated on holdingsCount becoming non-zero from
        // loadFinance) fires, the maps will already carry the last
        // successful per-ticker scores so RatingPill renders immediately
        // even when the sweep guard short-circuits as "still fresh".
        hydrateInsights(),
        refreshPending(),
      ]);
      // v1.19 (NCC#202): write recurring rules' due occurrences (missed days
      // included). After settings, for the base currency. Runs again after
      // every pull (useSyncStore) and when prices arrive (below).
      // v2 (NCC#454): a guest has no pull to wait for, so the one-time orphaned
      // portfolio cash repair runs here. A signed-in user's runs after a clean pull.
      void import('../lib/guestMode')
        .then((g) => g.isGuestMode())
        .then(async (guest) => {
          if (!guest) return;
          const { repairOrphanedCash } = await import('../lib/orphanCashRepair');
          if (await repairOrphanedCash()) await useFinanceStore.getState().load();
        })
        .catch(() => {});
      void recurringStore().then((s) => s.materialize());
      // v1.2 follow-up — BUG-5. Migrate the legacy savingsBufferAmount into
      // the unified Emergency Buffer goal. Reads the setting after settings +
      // savings goals both loaded. Idempotent across cold starts — the
      // store's ensureBufferGoal() short-circuits when a buffer already
      // exists, so we only ever migrate the legacy value once.
      const { savingsBufferAmount, baseCurrency } = useSettingsStore.getState();
      void ensureBufferGoal({ migrateAmount: savingsBufferAmount, currency: baseCurrency });
      void refreshTemplates();
      // App-start budget check — surfaces any threshold that crossed while
      // the app was closed (e.g. user added a transaction on another device,
      // sync brought it in, current-month spend is now over 80%). The
      // localStorage tracker inside checkBudgetThresholds prevents re-firing
      // the same tier if the user already saw the alert before.
      void checkBudgetThresholds(
        useFinanceStore.getState().transactions,
        useFinanceStore.getState().budgetCategories,
        useFinanceStore.getState().fxRates,
      );
      // App-start task reminder reconcile. Cancels orphan alarms for tasks
      // that were deleted while the app was closed, then re-arms every
      // currently-incomplete task with a future due date. Idempotent.
      // (#392) Loaded on demand: the reconcile runs after mount, not at startup.
      void import('../lib/taskReminders').then((r) => r.reconcileTaskReminders(useTaskStore.getState().tasks));
      // Portfolio EoD tick — schedules (or cancels) today's 4:05pm + 4:35pm
      // ET alarms based on trading-day check + current holdings + Settings
      // toggle. Re-runs on every portfolio refresh too so the backup body
      // stays close to truth.
      void import('../lib/portfolioEod').then((m) => m.runPortfolioEodTick());
      // News alerts — fires for any unseen owned-ticker headlines or
      // index ±1.5% move detected since last run. On cold start there's
      // usually no fresh news yet (refresh hasn't run), so this is mostly
      // a safety net; the heavier work happens after refreshPortfolio.
      void import('../lib/newsAlerts').then((m) => m.runNewsAlertsTick());
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberate mount-only cold-start hydration sequence; all referenced load*/refresh* are stable Zustand actions, adding them wouldn't change behavior but the `[]` documents the "runs once per AppShell mount" intent
  }, []);

  // ─── Portfolio auto-refresh on cold start ────────────────────────────
  //
  // Fires ONCE per AppShell mount, after holdings (or watchlist) have been
  // populated by the load() Promise.all above. We gate on `holdingsCount`
  // because the previous version of this lived in Dashboard.tsx and ran on
  // first mount when the store was still empty — it hit the early-return
  // in refreshPortfolio() and never updated net worth. Users had to open
  // the Portfolio tab manually for live numbers to populate.
  //
  // force:false here means we trust the cache layer's soft TTL (60s on
  // Finnhub, similar on others). Back-to-back app launches won't burn
  // through the free-tier rate budget. The user's manual ↻ button still
  // calls refreshPortfolio() with no args → force:true.
  useEffect(() => {
    if (didColdStartRefreshRef.current) return;
    if (holdingsCount === 0 && watchlistCount === 0) return;
    didColdStartRefreshRef.current = true;
    void refreshPortfolio({ force: false }).then(() => {
      // v1.2 — kick BOTH Insights tiers after the portfolio refresh. The
      // technical pass is gated daily by lib/insightsCache.ts; the
      // fundamental pass is gated weekly. Inputs are read from Dexie caches
      // (24h technicals, 7d fundamentals) so neither hits the network on a
      // warm-cache cold start. Both run sequentially per ticker and
      // fire-and-forget so navigation isn't blocked.
      void recomputeInsights();
      void recomputeFundamentals();
    });
  }, [holdingsCount, watchlistCount, refreshPortfolio, recomputeInsights, recomputeFundamentals]);

  // ─── Portfolio auto-refresh on resume after long background ──────────
  //
  // @capacitor/app emits `appStateChange` with `isActive: true|false` when
  // the OS sends the app to background / foreground. We capture the
  // background timestamp on every deactivation and, on the next activation,
  // refresh if we've been away >20min. Shorter resumes (quick tab-outs)
  // are no-ops — relying on the cache layer here would still gate, but
  // we'd rather not even schedule the refresh round-trip.
  //
  // Listener only attaches on native platforms — on web (dev) there's no
  // appStateChange surface and we don't want to leak a dangling subscription
  // promise on hot-reload.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let lastBackgroundedAt = 0;
    const subPromise = CapacitorApp.addListener('appStateChange', (state) => {
      if (state.isActive) {
        // v1.18.1 (limecore#58): the auto-lock check also runs on resume, so
        // returning after the idle limit locks straight away.
        bumpActivity();
        if (
          lastBackgroundedAt > 0 &&
          Date.now() - lastBackgroundedAt > RESUME_REFRESH_THRESHOLD_MS
        ) {
          void refreshPortfolio({ force: false }).then(() => {
            // v1.2 — re-tick Insights on the same long-resume path. The
            // technical-tier guard means this only actually iterates once
            // per calendar day; the fundamental-tier guard once per week.
            // Both calls are still cheap on subsequent resumes because the
            // sweep timestamps short-circuit before any signal math runs.
            void recomputeInsights();
            void recomputeFundamentals();
          });
        }
        // Reset so we don't re-fire on a subsequent quick resume.
        lastBackgroundedAt = 0;
      } else {
        lastBackgroundedAt = Date.now();
      }
    });
    return () => {
      // Listener cleanup is best-effort — promise resolves asynchronously,
      // but the listener itself is idempotent so a late-arriving remove is
      // safe even if the component is unmounted in between.
      subPromise.then((s) => s.remove()).catch(() => {});
    };
  }, [refreshPortfolio, recomputeInsights, recomputeFundamentals, bumpActivity]);

  // Auto-lock timer. Never armed off Android (desktop, and web since
  // 2026-09-18): with the lock screen gone there,
  // firing `lock()` would flip `unlocked` to false with nothing rendering the
  // gate, so it would either do nothing or — the day someone reinstates the
  // gate without reading this — silently strand the user behind a PIN pad the
  // desktop build never asked them to set.
  useEffect(() => {
    if (!APP_LOCK_APPLIES || autoLockMin <= 0) return;
    const id = setInterval(() => {
      const idleMs = Date.now() - lastActivity;
      if (idleMs > autoLockMin * 60_000) lock();
    }, 30_000);
    return () => clearInterval(id);
  }, [autoLockMin, lastActivity, lock]);

  // Track activity
  useEffect(() => {
    bumpActivity();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed on route change only; bumpActivity is a stable Zustand action
  }, [location.pathname]);

  useEffect(() => {
    const onAct = () => bumpActivity();
    window.addEventListener('pointerdown', onAct);
    window.addEventListener('keydown', onAct);
    return () => {
      window.removeEventListener('pointerdown', onAct);
      window.removeEventListener('keydown', onAct);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only listener registration; bumpActivity is a stable Zustand action
  }, []);

  // ─── v1.9 Item 14b #9 — keyboard-driven transaction entry ─────────────
  //
  // Desktop only: a phone has no keyboard to trigger this from, and the full
  // Add Transaction screen is the better surface with a thumb.
  //
  // `n` fires only when the user is not already typing — otherwise typing an
  // "n" into any input on the app would open a dialog over it. Ctrl/Cmd+K is
  // unconditional, since it cannot collide with text entry.
  useEffect(() => {
    if (tier !== 'desktop') return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const typing =
        !!el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.isContentEditable);
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setQuickAddMounted(true);
        setQuickAddOpen(true);
        return;
      }
      if (e.key === 'n' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setQuickAddMounted(true);
        setQuickAddOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tier]);

  // NCC#424: while a field has the keyboard up, the tab bar and the FAB step
  // aside, so the form and its Save stay reachable above the keyboard.
  // v1.24 (#424): typing hides the bar and the FAB so they never ride on the
  // keyboard; a kit sheet or dialog hides them too (Build Order step 5).
  const overlay = useOverlayOpen();
  const typing = useTextEntryFocus(isPhone) || overlay;
  // v1.24 (NCC#425): phone only. On tablet and desktop the page header's
  // "+ Log" opens the same sheet (AppHeader).
  const showFAB = isPhone && !typing && hasQuickLog(location.pathname);

  return (
    // Phone keeps the original column exactly; tablet/desktop become a row
    // with the SideNav as the first child.
    <div className={`min-h-full flex bg-bg text-text ${isPhone ? 'flex-col' : 'flex-row'}`}>
      {!isPhone && <SideNav rail={rail} onToggle={toggleRail} />}
      {/* Wrapper so the banner + main stay a column inside the row. On phone
          it is a transparent passthrough — flex-1 column inside a column. */}
      <div className="flex flex-1 min-w-0 flex-col">
        {/* NCC#420: the status-bar inset is an opaque block first in the
            column, outside the scroller. As padding inside <main> it scrolled
            away with the content, so text and the sticky header slid under
            the status bar. The strips below it need only their own 0.5rem. */}
        <div aria-hidden="true" className="status-inset bg-bg" />
        {/* v1.23 (limecore#136): a scheduled account deletion, with Cancel.
            First in the column, in flow (NCC#381): it pushes the header down
            rather than covering it. Strips here use `top-strip` (index.css). */}
        {signedIn && <Suspense fallback={null}><PendingDeletionBanner /></Suspense>}
        <OfflineBanner />
        {/* v1.16 (limecore#16) — once, for people who used the app under the old policy. */}
        <Suspense fallback={null}><PolicyUpdatedNote /></Suspense>
        {/* v1.20 (limecore#71) — offers error reports once, on the second
            signed-in launch; never to a guest (no session). It decides itself. */}
        {signedIn && <Suspense fallback={null}><ReportPromptCard /></Suspense>}
        {/* v1.21.1 (limecore#87) — the opt-in question, once per owner; keyed
            so signing in asks the account's own question. It decides itself. */}
        <Suspense fallback={null}><ConsentPromptCard key={signedIn ? 'account' : 'guest'} /></Suspense>
        {undoPending && <Suspense fallback={null}><UndoBar /></Suspense>}
        {/* pb-32 (128px) gives clear space below the last card so it isn't clipped
          * by the fixed BottomTabBar (which is ~80px + its own safe-bottom inset). */}
        {/* v1.2 follow-up — pb-32 → pb-44. The floating panel tab bar sits
            ~80px above the safe-area inset; pb-32 (128px) left only ~16px of
            clearance, so the last row of any screen got clipped or hidden
            behind the bar. pb-44 (176px) gives generous breathing room so
            the last item, FAB sheets, and bottom-pinned controls sit clear. */}
        {/* v1.9 — that clearance only exists to clear the bottom bar, so above
            the phone tier (where the bar is gone) it is dead space; pb-10 just
            keeps the last card off the viewport edge. */}
        {/* NCC#424: the phone pad clears the FAB (its top edge is 10.5rem plus
            the gesture-bar inset) with 1.5rem to spare, so the last card's
            end is never under it. */}
        <main className={`flex-1 overflow-y-auto ${isPhone ? 'pb-safe-48' : 'pb-10'}`}>
          {/* v1.9 Item 14 — the column was `max-w-md` (448px) at every width,
              which is why a desktop window showed a phone-width strip.
              Revised TWICE after owner review, and the cap was the problem
              both times — first `max-w-4xl` (896px), then `max-w-[1800px]`.
              Each still stranded everything past the cap as dead space on a
              wide monitor, which was the original complaint. **There is no cap
              on the desktop tier now: the column IS the shell.** What stops
              cards from stretching is the column count, not a container width
              — the screens tile with `auto-fill`, so they add columns as the
              window grows instead of widening the cards. Any future max-width
              here re-creates the dead space; widen the card minimum instead. */}
          <div
            // v1.9 — `pt-4` at desktop so the top of the frame matches the
            // grid gap; the side gutter (px-8) is deliberately twice that.
            // A 12px top against a 32px side read as an accident.
            className={`mx-auto w-full ${
              isPhone ? 'pt-3 max-w-md px-4' : tier === 'tablet' ? `pt-3 px-5 ${wideTablet ? 'max-w-5xl' : 'max-w-3xl'}` : 'pt-4 px-8'
            }`}
          >
            {/* v1.2 — PageTransition keyed on route's first segment cross-fades
                + lifts page content on inter-section navigation. Deep nav
                within a section (Finance overview → Add Transaction) doesn't
                re-trigger; only Finance → Studies-style jumps animate. Keeps
                motion meaningful per the v1.2 design brief. */}
            {/* v1.16 (#48) — Android only, once a day, off in Settings. Renders
                nothing unless F-Droid has a newer build than this one. */}
            <Suspense fallback={null}><FdroidUpdateNote /></Suspense>
            <PageTransition>
              {/* v1.17 (limecore#13) — screens are lazy chunks. The boundary
                  sits here, inside the shell, so the tab bar and side nav
                  stay put while a screen's chunk loads. */}
              <Suspense fallback={null}>
                <Outlet />
              </Suspense>
            </PageTransition>
          </div>
        </main>
      </div>
      {showFAB && (
        <QuickLogFAB
          onClick={() => (setQuickLogTab(quickLogTabFor(location.pathname)), setQuickLogMounted(true), setQuickLogOpen(true))}
        />
      )}
      <QuickLogListener
        onOpen={(tab) => (setQuickLogTab(tab ?? quickLogTabFor(location.pathname)), setQuickLogMounted(true), setQuickLogOpen(true))}
      />
      {isPhone && !typing && <BottomTabBar />}
      {/* One boundary each: a sheet still loading must not hide the other. */}
      {quickLogMounted && (
        <SheetBoundary
          onFail={() => {
            setQuickLogMounted(false);
            setQuickLogOpen(false);
            setQuickLogSheet(() => lazy(loadQuickLog));
          }}
        >
          <Suspense fallback={null}>
            <QuickLogBottomSheet open={quickLogOpen} initialTab={quickLogTab} onClose={() => setQuickLogOpen(false)} />
          </Suspense>
        </SheetBoundary>
      )}
      {quickAddMounted && (
        <SheetBoundary
          onFail={() => {
            setQuickAddMounted(false);
            setQuickAddOpen(false);
            setQuickAddSheet(() => lazy(loadQuickAdd));
          }}
        >
          <Suspense fallback={null}>
            <QuickAddOverlay open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
          </Suspense>
        </SheetBoundary>
      )}
    </div>
  );
}

/** v1.24 (NCC#425): openQuickLog() from a page or the desktop "+ Log". */
function QuickLogListener({ onOpen }: { onOpen: (tab?: 'expense' | 'task') => void }) {
  const ref = useRef(onOpen);
  useEffect(() => {
    ref.current = onOpen;
  });
  useEffect(() => {
    const h = (e: Event) => ref.current((e as CustomEvent<'expense' | 'task' | undefined>).detail);
    window.addEventListener(QUICK_LOG_EVENT, h);
    return () => window.removeEventListener(QUICK_LOG_EVENT, h);
  }, []);
  return null;
}
