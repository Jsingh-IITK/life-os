-- 0023 — Net worth is what is put away, minus what is owed.
--
-- The user's definition (2026-11-30): net worth = the emergency fund, savings
-- and investment accounts, minus card and loan debt. Day-to-day accounts (the
-- salary and spending accounts) are never part of it. "Put away" is exactly
-- the accounts the user marks counts_as_savings (0020), so one switch in
-- Settings → Accounts decides both what counts as saved and what counts here.
--
-- Consequences, all intended: salary arriving does not move net worth;
-- moving money into the emergency fund raises it; spending on a card lowers
-- it; paying the card from the salary account raises it (the debt falls).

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
    and ((la.account_class = 'ASSET' and la.counts_as_savings) or la.account_class = 'LIABILITY')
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
  'Month-end net worth: accounts marked counts_as_savings minus liabilities, cumulative from postings.';
