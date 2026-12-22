import { Suspense, useMemo, useState, type ReactNode } from 'react';
import { homeLazy } from '../lib/homeLazy';
import { useTranslation } from 'react-i18next';
import AppHeader from '../components/AppHeader';
import StatCard from '../components/StatCard';
import SuiteAppLink from '../components/SuiteAppLink';
import RoutingStrip from '../components/RoutingStrip';
import { useActiveTheme } from '../lib/theme';
import ModuleSummaryCard from '../components/ModuleSummaryCard';
import HabitsDashboardStrip from '../components/HabitsDashboardStrip';
import WorkRatingCard from '../components/WorkRatingCard';
import Part from '../components/HomePart';
import { computerNoteDue } from '../lib/computerApps';
import { reviewCardDue } from '../lib/reviewCard';
// v1.22 (NCC#278): loaded only on Sunday evening, once per week.
const WeeklyReviewCard = homeLazy(() => import('../components/WeeklyReviewCard'));
import { useSessionStore } from '../store/useSessionStore';
import { useSyncStore } from '../store/useSyncStore';
// v1.22 (StudyDesk#260): loaded only when due, outside the startup bundle.
const ComputerAppsNote = homeLazy(() => import('../components/ComputerAppsNote'));
import ListRow from '../components/ListRow';
import ProgressBar from '../components/ProgressBar';
import { useFinanceStore } from '../store/useFinanceStore';
import { limitInBase } from '../lib/budgetLimit';
import { useStudiesStore } from '../store/useStudiesStore';
import { liveGpa } from '../utils/gpa';
import { gpaSuffix as scaleSuffix, meterValue } from '../lib/gradeScale';
import { useFitnessStore } from '../store/useFitnessStore';
import { useTaskStore } from '../store/useTaskStore';
import { useBraindumpStore } from '../store/useBraindumpStore';
import { useGoalsStore } from '../store/useGoalsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { computeGoalProgress } from '../lib/goals';
import { useGoalDataSources } from '../lib/useGoalDataSources';
import { buildWeeklyReview } from '../lib/weeklyReview';
import { formatCurrency, isOverdue, isToday, localDateKey, parseDateLocal, formatNumber, formatPercent, formatMinutes } from '../utils/formatters';
import { postedToday } from '../lib/postedToday';
import { formatQuotePrice } from '../lib/quoteDisplay';

import { useShellTier } from '../lib/useShell';
import {
  HEIGHT_ROWS, clampSpan, columnsFor, heightOf, loadLayout, resetLayout, saveLayout,
  type Height, type LayoutItem, type WidgetId,
} from '../lib/homeLayout';

// The Rack theme's meters, loaded only when that theme is active.
const RackBudgetMeter = homeLazy(() => import('../components/RackBudgetMeter'));
const RackMeterBank = homeLazy(() => import('../components/RackDashboard').then((m) => ({ default: m.RackMeterBank })));
const RackChannels = homeLazy(() => import('../components/RackDashboard').then((m) => ({ default: m.RackChannels })));
const CrossDomainCard = homeLazy(() => import('../components/CrossDomainCard'));
const ShowMore = homeLazy(() => import('../components/ShowMore'));
// v2 (NCC#449): the Today timeline and the arrange controls, with their strings.
const TodayTimelineCard = homeLazy(() => import('../components/TodayTimelineCard'));
const ArrangeToggle = homeLazy(() => import('../components/HomeArrange').then((m) => ({ default: m.ArrangeToggle })));
const WidgetControls = homeLazy(() => import('../components/HomeArrange').then((m) => ({ default: m.WidgetControls })));
const ArrangePanel = homeLazy(() => import('../components/HomeArrange').then((m) => ({ default: m.ArrangePanel })));
// v1.22 (NCC#294): loaded only on a day something was posted.
const PostedTodayCard = homeLazy(() => import('../components/PostedTodayCard'));


// v1.24 (E7): the brand name, not translated; sentence case like every title.
const HQ_TITLE = 'Nexus HQ';
export default function Dashboard() {
  const { t } = useTranslation();
  // v2 (NCC#449): one saved arrangement per screen size.
  const tier = useShellTier();
  const [saved, setSaved] = useState<{ tier: typeof tier; items: LayoutItem[] }>(() => ({ tier, items: loadLayout(tier) }));
  const items = saved.tier === tier ? saved.items : loadLayout(tier);
  const [editing, setEditing] = useState(false);
  const update = (next: LayoutItem[]) => {
    saveLayout(tier, next);
    setSaved({ tier, items: next });
  };
  // The edit helpers load with the Arrange panel, not at startup.
  const edit = (f: (m: typeof import('../lib/homeLayoutEdit')) => LayoutItem[]) =>
    void import('../lib/homeLayoutEdit').then((m) => update(f(m)));
  const transactions = useFinanceStore((s) => s.transactions);
  // v1.22 (NCC#294): what recurring rules posted today; dismissing hides it.
  const [postedDismissed, setPostedDismissed] = useState(false);
  const posted = useMemo(() => (postedDismissed ? [] : postedToday(transactions)), [transactions, postedDismissed]);
  const budgetCategories = useFinanceStore((s) => s.budgetCategories);
  const fxRates = useFinanceStore((s) => s.fxRates);
  const stockQuotes = useFinanceStore((s) => s.stockQuotes);

  const studies = useStudiesStore((s) => s.currentImport);
  const user = useSessionStore((s) => s.user);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  // Decided once per mount; dismissing hides it at once.
  const [computerNote, setComputerNote] = useState(() => computerNoteDue(user, lastSyncedAt));
  const [reviewCard, setReviewCard] = useState(() => reviewCardDue());
  const studyCourses = useStudiesStore((s) => s.courses);
  const previousGpa = useStudiesStore((s) => s.previousGpa);
  // v1.18.2 — StudyDesk's scale from the account (or NCC's guess without one).
  const gradeScale = useStudiesStore((s) => s.gradeScale);

  const sessions = useFitnessStore((s) => s.sessions);

  const tasks = useTaskStore((s) => s.tasks);
  const braindumpEntries = useBraindumpStore((s) => s.entries);
  // v1.15 Item 10 — Goals and Review cards.
  const goals = useGoalsStore((s) => s.goals);
  const holdings = useFinanceStore((s) => s.holdings);
  const studySessions = useStudiesStore((s) => s.studySessions);
  const baseCurrency = useSettingsStore((s) => s.baseCurrency);

  // Portfolio auto-refresh used to live here, but Dashboard mounts as a child
  // of AppShell — at first-mount the holdings store is still empty (AppShell's
  // load() is in flight), so the refresh saw `holdings: []` and bailed on the
  // empty-portfolio early-return. The net-worth widgets then sat on stale data
  // until the user navigated to /finance/portfolio, which has its own
  // mount-effect refresh that runs *after* holdings are populated.
  //
  // Auto-refresh now lives in AppShell, gated on `holdings.length` so it only
  // fires once holdings are actually loaded. Keep the selector above so the
  // Dashboard can still see live state — but no longer trigger a refresh here.

  const monthExpenses = useMemo(() => {
    // v1.18.1 (NCC#148): this month of THIS year. Comparing getMonth() alone
    // counted every past October against this October's budget.
    const month = localDateKey(new Date()).slice(0, 7);
    return transactions
      .filter((t) => t.type === 'expense' && localDateKey(parseDateLocal(t.date)).slice(0, 7) === month)
      .reduce((s, t) => s + t.amount, 0);
  }, [transactions]);

  const monthBudget = useMemo(
    () => budgetCategories.reduce((s, c) => s + limitInBase(c, baseCurrency, fxRates, user?.id), 0),
    [budgetCategories, baseCurrency, fxRates, user?.id]
  );
  const budgetPct = monthBudget > 0 ? Math.round((monthExpenses / monthBudget) * 100) : 0;
  // v1.15 (Item 13) — Rack adds two things the free theme never renders.
  const rack = useActiveTheme() === 'rack';
  // Rack's budget meter holds last month's spend as its peak.
  const lastMonthExpenses = useMemo(() => {
    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return transactions
      .filter((t) => {
        if (t.type !== 'expense') return false;
        const d = parseDateLocal(t.date);
        return d.getFullYear() === prev.getFullYear() && d.getMonth() === prev.getMonth();
      })
      .reduce((s, t) => s + t.amount, 0);
  }, [transactions]);

  // v2 polish (NCC#526): a card past its height opens in place.
  const [openCards, setOpenCards] = useState({ tasks: false, goals: false });
  const moreRow = (card: 'tasks' | 'goals', over: number) =>
    over > 0 ? (
      <Suspense fallback={null}>
        <ShowMore count={over} open={openCards[card]} onToggle={() => setOpenCards((o) => ({ ...o, [card]: !o[card] }))} />
      </Suspense>
    ) : undefined;

  const tasksToday = tasks.filter((t) => !t.completed && t.dueDate && isToday(t.dueDate)).length;
  const tasksOverdue = tasks.filter((t) => !t.completed && t.dueDate && isOverdue(t.dueDate)).length;
  const tasksOpen = tasks.filter((t) => !t.completed);

  // HYG-4 — was memoised on [sessions], which pinned the seven-day window to
  // whenever the session list last changed: leave the app open across midnight
  // and the count kept measuring yesterday's week. Recomputing per render is a
  // filter over a short array and costs nothing measurable.
  //
  // The Date.now() call keeps this render impure and the rule is right about
  // that, but the impurity IS the feature — the window has to move with the
  // clock. Scoped rather than rewritten, since the only pure alternative is a
  // ticking clock in state for a number that changes once a day.
  // eslint-disable-next-line react-hooks/purity
  const weekAgo = Date.now() - 7 * 86400000;
  const workoutsThisWeek = sessions.filter((s) => parseDateLocal(s.date).getTime() > weekAgo).length;

  // v1.22 (NCC#262): no grades yet is no GPA, not 0.00.
  const gpa = liveGpa(studies);
  const gpaDelta = studies && gpa != null && previousGpa != null
    ? `${gpa - previousGpa >= 0 ? '↑' : '↓'} ${formatNumber(Math.abs(gpa - previousGpa), 2)} ${t('dash.pts')}`
    : studies ? t('dash.coursesCount', { count: studyCourses.length }) : t('dash.noImports');

  // Same inputs and the same computeGoalProgress the Goals screen uses, so a
  // percentage here can never disagree with the one a tap away.
  // v1.22 (NCC#263): one shared hook builds the inputs for all three screens.
  const goalData = useGoalDataSources();
  const activeGoals = useMemo(
    () =>
      goals
        .filter((g) => !g.completed && !g.deletedAt)
        .map((g) => ({ goal: g, pct: Math.max(0, Math.min(100, Math.round(computeGoalProgress(g, goalData).percent))) })),
    [goals, goalData],
  );

  // This week so far, from the builder the Review screen itself uses.
  const week = useMemo(
    () => buildWeeklyReview({
      transactions, courses: studyCourses, sessions: studySessions, workouts: sessions, tasks,
      currentGpa: gpa, holdings,
    }),
    [transactions, studyCourses, studySessions, sessions, tasks, gpa, holdings],
  );

  // v1.19 (NCC#213): ≈ when a subject is between two report grades, as StudyDesk.
  const gpaDisplay = studies && gpa != null ? (studies.gpaProjection ? '≈' : '') + formatNumber(gpa, 2) + scaleSuffix(gradeScale) : '—';

  // Each widget is drawn for a height (how many rows it shows) and, on a phone,
  // for half width (`compact`: tags and secondary lines drop out).
  const widgets: Record<WidgetId, (h: Height, compact: boolean) => ReactNode> = {
    today: (h, compact) => (
      <Suspense fallback={<div aria-hidden="true" className="panel p-4 min-h-[8rem]" />}>
        <TodayTimelineCard rows={HEIGHT_ROWS[h]} compact={compact} />
      </Suspense>
    ),
    habits: (h) => <HabitsDashboardStrip limit={HEIGHT_ROWS[h]} />,
    // v1.5 — Work domain daily self-assessment. Self-gates: renders only when
    // the active Life Profile includes Work, on weekday afternoons.
    work: () => <WorkRatingCard />,
    // v1.2 — Cross-domain life-patterns rotator; handles its own baseline /
    // quiet / insight states. v1.24 (NCC#427): loaded on demand; the
    // placeholder holds the card's height so nothing below it jumps.
    patterns: () => (
      <Suspense fallback={<div aria-hidden="true" className="panel p-4 min-h-[4.75rem]" />}>
        <CrossDomainCard />
      </Suspense>
    ),
    overview: (h, compact) => (
      <div>
          <div className="sec mb-2">{t('dash.overview')}</div>
          {/* Rack: the budget read off a meter face with the limit printed on
              it. Only when there is a budget to read. */}
          {rack && monthBudget > 0 && (
            <div className="mb-2">
              <Suspense fallback={null}>
                <RackBudgetMeter spent={monthExpenses} limit={monthBudget} lastMonthSpent={lastMonthExpenses} />
              </Suspense>
            </div>
          )}
          {/* Stays 2-up in its column at every width — these are four small
              stat tiles and a 1×4 row of them reads as a strip, not a group. */}
          {rack ? (
            <Suspense fallback={null}>
            <div className="space-y-2">
              <RackMeterBank
                // v1.18.2: the meter runs over the account's scale. On a
                // lower-is-better scale (German 1–6) it is read the other way
                // round, so a fuller meter is always the better grade.
                gpa={gpa != null ? meterValue(gpa, gradeScale) : null}
                gpaMax={gradeScale.max}
                gpaPrevious={studies && previousGpa != null ? meterValue(previousGpa, gradeScale) : null}
                gpaDisplay={gpaDisplay}
                workouts={workoutsThisWeek}
                workoutTarget={4}
                tasksDue={tasksToday + tasksOverdue}
                tasksOverdue={tasksOverdue}
              />
              <RackChannels tasks={tasks} />
            </div>
            </Suspense>
          ) : (
          <div className={`grid ${compact ? 'grid-cols-1' : 'grid-cols-2'} gap-2`}>
            <StatCard
              value={formatCurrency(Math.max(0, monthBudget - monthExpenses), baseCurrency)}
              label={t('dash.budgetLeft')}
              sub={monthBudget > 0 ? t('dash.pctUsed', { pct: budgetPct }) : t('dash.noBudgets')}
              tone={budgetPct > 90 ? 'danger' : budgetPct > 70 ? 'warning' : 'success'}
              highlight
            />
            <StatCard
              value={gpaDisplay}
              label={t('dash.gpa')}
              sub={gpaDelta}
              tone={studies ? 'success' : 'default'}
              action={<SuiteAppLink app="studydesk" route="plan" />}
            />
            {h !== 's' && <StatCard
              value={`${workoutsThisWeek}×`}
              label={t('dash.workoutsWk')}
              sub={workoutsThisWeek >= 4 ? t('dash.onTarget') : workoutsThisWeek === 0 ? t('dash.noWorkoutsYet') : t('dash.pushHarder')}
              action={<SuiteAppLink app="limelog" route="today" />}
            />}
            {h !== 's' && <StatCard
              value={tasksToday}
              label={t('dash.tasksToday')}
              sub={tasksOverdue > 0 ? t('dash.overdueWarn', { count: tasksOverdue }) : t('dash.allOnTrack')}
              tone={tasksOverdue > 0 ? 'danger' : 'default'}
            />}
          </div>
          )}
      </div>
    ),
    finance: (h, compact) => (
      <ModuleSummaryCard title={t('domains.finance')} icon="finance" tag={monthBudget > 0 ? t('dash.tagLive') : t('dash.tagIdle')} tone={monthBudget > 0 ? 'ok' : 'muted'} to="/finance" compact={compact}>
            {monthBudget > 0 ? (
              <ProgressBar
                label={t('dash.budgetUsed')}
                value={monthExpenses}
                max={monthBudget || 1}
                format={(v, m) => formatPercent(Math.round((v / m) * 100), 0)}
              />
            ) : (
              <Empty msg={t('dash.noBudgetsYet')} />
            )}
            {/* Small: the budget alone; medium: and a holding; large: three. */}
            {h !== 's' && (stockQuotes[0] ? (
              stockQuotes.slice(0, h === 'l' ? 3 : 1).map((q) => (
                <ListRow
                  key={q.ticker}
                  label={`${q.ticker} ${q.cached ? t('dash.cached') : ''}`}
                  value={formatQuotePrice(q)}
                />
              ))
            ) : (
              <Empty msg={t('dash.noHoldings')} />
            ))}
          </ModuleSummaryCard>
    ),
    tasks: (h, compact) => (
          <ModuleSummaryCard more={moreRow('tasks', tasksOpen.length - HEIGHT_ROWS[h])} title={t('nav.tasks')} icon="tasks" tag={tasksOverdue > 0 ? t('dash.tagOverdue') : tasksOpen.length > 0 ? t('dash.tagOpen') : t('dash.tagClear')} tone={tasksOverdue > 0 ? 'danger' : tasksOpen.length > 0 ? 'warn' : 'ok'} to="/tasks" compact={compact}>
            {tasksOpen.length > 0 ? (
              tasksOpen.slice(0, openCards.tasks ? undefined : HEIGHT_ROWS[h]).map((task) => (
                <ListRow
                  key={task.id}
                  label={task.title}
                  tag={compact ? undefined : task.dueDate && isOverdue(task.dueDate) ? { text: t('dash.late'), tone: 'red' } :
                       task.dueDate && isToday(task.dueDate) ? { text: t('dash.today'), tone: 'amber' } : undefined}
                />
              ))
            ) : (
              <>
                <Empty msg={t('dash.allClear')} />
                <Empty msg={t('dash.tapToAdd')} />
              </>
            )}
            {tasksOpen.length === 1 && <Empty msg=" " />}
          </ModuleSummaryCard>
    ),
    braindump: (h, compact) => (
          <ModuleSummaryCard
            title={t('domains.braindump')}
            icon="sparkle"
            tag={braindumpEntries.length > 0 ? t('dash.tagOpen') : t('dash.tagClear')}
            tone={braindumpEntries.length > 0 ? 'warn' : 'ok'}
            to="/braindump"
            compact={compact}
          >
            {braindumpEntries.length > 0 ? (
              braindumpEntries.slice(0, HEIGHT_ROWS[h]).map((e) => (
                <ListRow key={e.id} label={firstLineOf(e.content)} />
              ))
            ) : (
              <>
                <Empty msg={t('braindump.emptyTitle')} />
                <Empty msg={t('dash.tapToAdd')} />
              </>
            )}
            {braindumpEntries.length === 1 && <Empty msg=" " />}
          </ModuleSummaryCard>
    ),
    goals: (h, compact) => (
          <ModuleSummaryCard
            more={moreRow('goals', activeGoals.length - HEIGHT_ROWS[h])}
            title={t('dash.goals')}
            icon="goals"
            tag={activeGoals.length > 0 ? t('dash.tagOpen') : t('dash.tagClear')}
            tone={activeGoals.length > 0 ? 'warn' : 'ok'}
            to="/goals"
            compact={compact}
          >
            {activeGoals.length > 0 ? (
              activeGoals.slice(0, openCards.goals ? undefined : HEIGHT_ROWS[h]).map(({ goal, pct }) => (
                <ListRow key={goal.id} label={goal.title} value={compact ? undefined : formatPercent(pct, 0)} />
              ))
            ) : (
              <>
                <Empty msg={t('goals.noGoalsTitle')} />
                <Empty msg=" " />
              </>
            )}
            {activeGoals.length === 1 && <Empty msg=" " />}
          </ModuleSummaryCard>
    ),
    review: (h) => (
          <ModuleSummaryCard title={t('dash.review')} icon="calendar" to="/review">
            <ListRow label={t('weeklyReview.tasks')} value={String(week.tasks.completed)} />
            {h !== 's' && <ListRow label={t('weeklyReview.workouts')} value={String(week.fitness.workoutCount)} />}
            {h === 'l' && <ListRow label={t('weeklyReview.studied')} value={formatMinutes(week.studies.studyMinutes)} />}
          </ModuleSummaryCard>
    ),
  };

  return (
    // v1.24 (E7): capped at 1,200 px on desktop like the other dashboards.
    <div className="desktop:max-w-[75rem] desktop:mx-auto">
      {/* v1.15 Item 10 — Goals and Review used to be two small chips here, and
          nowhere in persistent nav since the v1.3 scope reduction. They are
          full module cards below now, Braindump's treatment, rather than a
          fifth tab (no new bottom-nav tabs, owner call 2026-09-17). */}
      <AppHeader
        title={HQ_TITLE}
        action={
          <Part>
            <Suspense fallback={null}>
              <ArrangeToggle editing={editing} onToggle={() => setEditing((e) => !e)} />
            </Suspense>
          </Part>
        }
      />
      {/* Notices that come and go (a rule posted something, a review is due)
          stay above the arrangeable cards: they are not part of the layout. */}
      <div className="space-y-3 mb-3 desktop:mb-[var(--desk-gap)]">
        {/* Rack: the inputs row — the suite made visible. Dashboard only. */}
        {rack && <RoutingStrip />}

        {/* v1.22 (StudyDesk#260): once, after the first week: NCC also runs
            on a computer with this account. */}
        {computerNote && user && (
          <Part>
            <Suspense fallback={null}>
              <ComputerAppsNote userId={user.id} onDone={() => setComputerNote(false)} />
            </Suspense>
          </Part>
        )}

        {/* v1.22 (NCC#278): Sunday evening, once a week. */}
        {reviewCard && (
          <Part>
            <Suspense fallback={null}>
              <WeeklyReviewCard onDone={() => setReviewCard(false)} />
            </Suspense>
          </Part>
        )}

        {/* v1.22 (NCC#294): what recurring rules posted today. */}
        {posted.length > 0 && (
          <Part>
            <Suspense fallback={null}>
              <PostedTodayCard items={posted} baseCurrency={baseCurrency} onDone={() => setPostedDismissed(true)} />
            </Suspense>
          </Part>
        )}
      </div>

      {/* v2 (NCC#449): the cards, in the order and sizes this device's screen
          size has saved (lib/homeLayout). One column on the phone, two on a
          tablet, three on a desktop; a card takes 1 to 3 of them. Every card
          is the same component it was before; only where it sits is chosen. */}
      <div
        className="grid items-start gap-3 desktop:gap-[var(--desk-gap)]"
        style={{ gridTemplateColumns: `repeat(${columnsFor(tier)}, minmax(0, 1fr))` }}
      >
        {items.map((item, i) => (
          <div
            key={item.id}
            // A widget with nothing to show (the work rating, most of the day)
            // takes no cell (NCC#470).
            className={`relative min-w-0 ${editing ? 'rounded-md outline outline-1 outline-dashed outline-border pt-10' : 'has-[>div:empty]:hidden'}`}
            style={{ gridColumn: `span ${clampSpan(item.span, tier)}` }}
          >
            {editing && (
              <Part>
                <Suspense fallback={null}>
                  <WidgetControls
                    id={item.id}
                    span={clampSpan(item.span, tier)}
                    height={heightOf(item)}
                    tier={tier}
                    first={i === 0}
                    last={i === items.length - 1}
                    onMove={(d) => edit((m) => m.moveItem(items, item.id, d))}
                    onResize={() => edit((m) => m.setSpan(items, item.id, m.nextSpan(clampSpan(item.span, tier), tier), tier))}
                    onHeight={() => edit((m) => m.setHeight(items, item.id, m.nextHeight(item.id, heightOf(item))))}
                    onRemove={() => edit((m) => m.removeItem(items, item.id))}
                  />
                </Suspense>
              </Part>
            )}
            {/* While arranging, taps move cards instead of opening them. */}
            <div className={editing ? 'pointer-events-none select-none' : undefined} inert={editing || undefined}>
              <Part>{widgets[item.id](heightOf(item), tier === 'phone' && clampSpan(item.span, tier) === 1)}</Part>
            </div>
          </div>
        ))}
      </div>
      {editing && (
        <Part>
          <Suspense fallback={null}>
            <ArrangePanel items={items} onAdd={(id) => edit((m) => m.addItem(items, id, tier))} onReset={() => setSaved({ tier, items: resetLayout(tier) })} />
          </Suspense>
        </Part>
      )}
    </div>
  );
}

/** First non-empty line of a braindump entry, capped for a one-line row. */
function firstLineOf(content: string): string {
  const line = (content || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
}

function Empty({ msg }: { msg: string }) {
  return <div className="text-[0.6875rem] text-text-muted/70 italic">{msg}</div>;
}
