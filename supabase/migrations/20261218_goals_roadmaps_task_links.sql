-- v2 — NCC#450 (folds #129, #130, #131): roadmaps, tasks linked to goals,
-- custom task tags, and a checklist goal type.
--
-- DRAFT. NOT APPLIED. Needs the owner's approval (CLAUDE.md §2: schema DDL
-- requires explicit approval) and must be live before the NCC release that
-- carries NCC#450. NCC pushes the new columns only on rows that use them, so a
-- device on the new build keeps syncing everything else until then, and the
-- first roadmap, link or tag fails to push (and is retried) until it is applied.
--
-- What it does
--   1. `roadmaps`           one new table: id, user, title, notes, stamps, tombstone.
--   2. `goals.roadmap_id`   nullable, which roadmap a goal belongs to.
--      `goals.position`     nullable, its place in that roadmap.
--   3. `goals.goal_type`    the CHECK gains 'task_checklist'.
--   4. `tasks.goal_id`      nullable, the goal a task counts towards (#129).
--      `tasks.tags`         nullable text[], the user's own tags (#130).
--
-- P1 (old versions keep working): nothing renamed or dropped. Every new column
-- is nullable and unknown to older NCC builds, which neither send nor read
-- them, so an older build's upsert leaves them as they are (an upsert only
-- touches the columns it sends). The CHECK only widens. An older build
-- pulling a 'task_checklist' goal shows it as a goal it has no label for
-- (the row falls back to the raw type name and shows 0 of 1); nothing breaks.
-- StudyDesk and LimeLog read none of these tables or columns.
-- P2: RLS and the policy are in this same migration.
--
-- Deliberately NOT here:
--   - No foreign keys from goals.roadmap_id or tasks.goal_id. Rows are
--     tombstoned, never deleted, and the client unlinks on delete; a plain
--     reference means a push of a goal before its roadmap (or a task before its
--     goal) cannot fail on ordering, as with recurring_rule_id.
--   - public.purge_soft_deleted() is not redefined. That function is shared by
--     all three apps and has changed since the last NCC migration that rewrote
--     it (live md5 151e97f2c7551d2d2e7593ae9e92e4b3 on 2026-12-18); copying it
--     here would risk undoing someone else's change. Roadmap tombstones stay
--     until a follow-up adds `delete from roadmaps where deleted_at < cutoff`
--     (Limekana/limecore issue linked from NCC#450).

-- ── 1. roadmaps ─────────────────────────────────────────────────────────────
create table if not exists public.roadmaps (
  id         uuid        primary key,
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  title      text        not null check (char_length(title) between 1 and 200),
  notes      text        check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists roadmaps_user_idx on public.roadmaps (user_id);

alter table public.roadmaps enable row level security;

create policy "Users manage own roadmaps"
  on public.roadmaps for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- NCC deletes by tombstone; account erasure cascades from auth.users.
revoke all on table public.roadmaps from anon, authenticated;
grant select, insert, update on table public.roadmaps to authenticated;

-- Last-writer-wins with "delete wins", as every other synced NCC table.
create trigger roadmaps_updated_at
  before insert or update on public.roadmaps
  for each row execute function public.set_updated_at();

create trigger zz_skip_noop_update
  before update on public.roadmaps
  for each row execute function public.skip_noop_update();

-- ── 2. goals: roadmap and position ──────────────────────────────────────────
alter table public.goals add column if not exists roadmap_id uuid;
alter table public.goals add column if not exists position   integer;

-- ── 3. goals: the checklist type ────────────────────────────────────────────
-- Live constraint read 2026-12-18: net_worth, task_count, workout_count,
-- reading_count, study_hours, lift_pr, gpa. Widened by one value.
alter table public.goals drop constraint if exists goals_goal_type_check;
alter table public.goals add constraint goals_goal_type_check
  check (goal_type = any (array[
    'net_worth', 'task_count', 'workout_count', 'reading_count',
    'study_hours', 'lift_pr', 'gpa', 'task_checklist'
  ]::text[]));

-- ── 4. tasks: goal link and tags ────────────────────────────────────────────
alter table public.tasks add column if not exists goal_id uuid;
alter table public.tasks add column if not exists tags    text[];

-- At most 8 tags of at most 24 characters: what the client allows. Written as
-- NOT VALID, then validated, so existing rows (all NULL) are checked once.
alter table public.tasks add constraint tasks_tags_check
  check (tags is null or (cardinality(tags) <= 8 and char_length(array_to_string(tags, '')) <= 8 * 24)) not valid;
alter table public.tasks validate constraint tasks_tags_check;
