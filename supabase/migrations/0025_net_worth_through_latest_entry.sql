-- Net worth by month ran to the current month by the database clock (UTC).
-- From midnight to 05:30 on the 1st in India, UTC is still the previous month,
-- so the new month's entries were missing from net worth. The series now runs
-- to the later of the current month and the latest month with entries.

create or replace view public.net_worth_by_month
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
    and la.account_class = 'ASSET' and la.counts_as_savings
  group by t.user_id, date_trunc('month', t.txn_date)::date
),
bounds as (
  select user_id, min(period_month) as first_month, max(period_month) as last_month
  from monthly
  group by user_id
),
months as (
  select b.user_id, g::date as period_month
  from bounds b
  cross join lateral generate_series(
    b.first_month,
    -- The database clock is UTC: early on the 1st in India it is still last
    -- month there. Running to the latest month with entries keeps them in.
    greatest(b.last_month, date_trunc('month', current_date)::date),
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
  'Month-end net worth: the balances of accounts marked counts_as_savings, through the later of this month and the latest entry.';
