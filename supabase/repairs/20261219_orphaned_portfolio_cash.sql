-- !! ALREADY RUN, ONCE, ON 2026-12-19. DO NOT RUN IT AGAIN. !!
-- NCC#477: its predicate deletes whatever has no owner *on the server right now*,
-- which includes a cash entry another device uploaded before its transfer. Kept
-- only as the record of what that run did.
--
-- NCC#454: server-side twin of the in-app one-time repair, which NCC#477 removed.
-- NOT a migration (no schema change) and NOT applied by NCC: the CTO ran it, once,
-- on 2026-12-19. Devices drop the removed entries on their next pull.
--
-- WHAT IT DELETES: live portfolio_cash_entries (soft delete: deleted_at = now(), the
-- same tombstone the app writes, so every device drops them on its next pull) whose
-- owner no longer exists:
--   1. deposit/withdrawal with no account_id whose related_id is a transaction that
--      is gone or itself deleted (a "Portfolio deposit" transfer deleted before #286);
--   2. sell whose related_id is a stock_sale that is gone or deleted;
--   3. buy whose related_id is a portfolio_lot that is gone or deleted, but ONLY for a
--      user with no live stock_sales (deleting a sold holding keeps its buys on purpose).
-- NEVER: dividend, adjust, entries with no related_id, or anything whose owner is live.
--
-- Step 1: look first (counts only, no amounts).
with orphan as (
  select e.id, e.user_id,
    case
      when e.type in ('deposit','withdrawal') and e.account_id is null
           and not exists (select 1 from transactions t where t.id = e.related_id and t.deleted_at is null) then 'move'
      when e.type = 'sell'
           and not exists (select 1 from stock_sales s where s.id = e.related_id and s.deleted_at is null) then 'sell'
      when e.type = 'buy'
           and not exists (select 1 from portfolio_lots l where l.id = e.related_id and l.deleted_at is null)
           and not exists (select 1 from stock_sales s where s.user_id = e.user_id and s.deleted_at is null) then 'buy'
    end as kind
  from portfolio_cash_entries e
  where e.deleted_at is null and e.related_id is not null
)
select kind, count(*) as entries, count(distinct user_id) as users from orphan where kind is not null group by kind order by kind;

-- Step 2: the repair (same predicate). Run on 2026-12-19; do not run again (see the top).
-- update portfolio_cash_entries e set deleted_at = now()
-- where e.deleted_at is null and e.related_id is not null and (
--   (e.type in ('deposit','withdrawal') and e.account_id is null
--      and not exists (select 1 from transactions t where t.id = e.related_id and t.deleted_at is null))
--   or (e.type = 'sell'
--      and not exists (select 1 from stock_sales s where s.id = e.related_id and s.deleted_at is null))
--   or (e.type = 'buy'
--      and not exists (select 1 from portfolio_lots l where l.id = e.related_id and l.deleted_at is null)
--      and not exists (select 1 from stock_sales s where s.user_id = e.user_id and s.deleted_at is null))
-- );
