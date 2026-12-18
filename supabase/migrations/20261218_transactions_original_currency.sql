-- v2 (NCC#222): choose the currency of a transaction.
-- DRAFT: NOT APPLIED. The owner approves before this runs (CLAUDE.md §2).
--
-- `transactions.amount` stays in the user's base currency, as today
-- (`transactions.currency` labels it). A transaction entered in another
-- currency keeps what was typed beside it:
--   original_amount   the amount entered, in original_currency (unsigned, like amount)
--   original_currency ISO 4217 code; always different from `currency`
-- Both are null for a transaction entered in the base currency, which is every
-- existing row. Additive and nullable: old app versions ignore the columns and
-- keep reading `amount`. Nothing else reads this table (NCC is its only writer).
--
-- A new app version sends the two columns only for a foreign-currency
-- transaction, so apply this BEFORE the NCC release that contains #222.

alter table public.transactions
  add column if not exists original_amount numeric,
  add column if not exists original_currency text;

alter table public.transactions
  drop constraint if exists transactions_original_currency_shape,
  add constraint transactions_original_currency_shape check (
    (original_amount is null and original_currency is null)
    or (original_amount is not null and original_amount >= 0
        and original_currency is not null and original_currency ~ '^[A-Z]{3}$')
  );

comment on column public.transactions.original_amount is
  'v2: the amount as entered, in original_currency. Null when entered in the base currency; amount is then the whole story.';
comment on column public.transactions.original_currency is
  'v2: currency the transaction was entered in, when not the base currency.';

-- Table-level grants and RLS (user_id = auth.uid()) already cover new columns.
-- If production grants are column-level for authenticated, add:
--   grant select (original_amount, original_currency), insert (original_amount, original_currency),
--     update (original_amount, original_currency) on public.transactions to authenticated;
