-- 0022 — Net worth at the end of each month.
--
-- Net worth = assets − liabilities. Under the debit-positive convention an
-- asset's natural balance is sum(amount) and a liability's is −sum(amount),
-- so assets − liabilities is simply the sum of every posting to ASSET and
-- LIABILITY accounts. Summed cumulatively up to each month's end, that is the
-- month-end net worth, derived from the ledger like every other figure.
--
-- A transfer between two of the user's own accounts nets to zero here; a card
-- purchase lowers it (the liability grows); paying the card changes nothing
-- (asset down, liability down by the same). Deleted transactions are ignored.
-- Months run from the user's first transaction to the current month, with
-- quiet months carrying the previous balance.

create view public.net_worth_by_month
with (security_invoker = true)
as
with monthly as (
  select t.user_id,
         date_trunc('month', t.txn_date)::date as period_month,
         sum(p.amount) as delta
  from public.transactions t
  join public.postings p on p.transaction_id = t.id and p.user_id = t.user_id
  join public.ledger_accounts la on la.id = p.ledger_account_id and la.user_id = t.user_id
  where t.deleted_at is null
    and la.account_class in ('ASSET', 'LIABILITY')
  group by t.user_id, date_trunc('month', t.txn_date)::date
),
bounds as (
  select user_id, min(period_month) as first_month
  from monthly
  group by user_id
),
months as (
  select b.user_id, g::date as period_month
  from bounds b
  cross join lateral generate_series(
    b.first_month,
    greatest(b.first_month, date_trunc('month', current_date)::date),
    interval '1 month'
  ) g
)
select mo.user_id,
       mo.period_month,
       coalesce((
         select sum(m.delta) from monthly m
         where m.user_id = mo.user_id and m.period_month <= mo.period_month
       ), 0)::bigint as net_worth
from months mo;

comment on view public.net_worth_by_month is
  'Month-end net worth (assets − liabilities) from postings, cumulative, per month from the first transaction.';

grant select on public.net_worth_by_month to authenticated;
