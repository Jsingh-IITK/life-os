-- 0020 — Savings are money moved, not money spent.
--
-- The user marks which of their own accounts hold savings (a savings
-- account, an FD, mutual funds). What they saved in a month is then the net
-- flow into those accounts: a transfer in from the salary account counts, a
-- transfer back out counts against it, and a move between two savings
-- accounts is zero. Nothing about it is an expense, so spending and net
-- worth stay exactly what they were (PRD: transfers and investment
-- contributions are not spending).
--
-- Opening balances and valuation adjustments are left out: money that was
-- already there, or a price that moved, is not something the user put away
-- this month.

alter table public.ledger_accounts
  add column counts_as_savings boolean not null default false,
  add constraint savings_are_assets
    check (not counts_as_savings or account_class = 'ASSET');

comment on column public.ledger_accounts.counts_as_savings is
  'The user''s own choice: money moved into this account counts as saved. ASSET accounts only.';

create or replace view public.month_summary
with (security_invoker = true)
as
select
  t.user_id,
  date_trunc('month', t.txn_date)::date as period_month,

  (-coalesce(sum(p.amount) filter (
      where la.account_class = 'INCOME' and coalesce(c.is_lifestyle, true)
   ), 0))::bigint as income,

  coalesce(sum(p.amount) filter (where la.account_class = 'EXPENSE'), 0)::bigint as expenses,

  (-coalesce(sum(p.amount) filter (
      where la.account_class = 'INCOME' and coalesce(c.is_lifestyle, true) = false
   ), 0))::bigint as realized_gains,

  count(distinct t.id)::integer as transaction_count,

  -- Net money moved into the accounts the user marked as savings. Assets are
  -- debit-positive, so money arriving is positive and leaving negative.
  coalesce(sum(p.amount) filter (
      where la.counts_as_savings and t.type not in ('opening_balance', 'adjustment')
   ), 0)::bigint as to_savings
from public.transactions t
join public.postings p
  on p.transaction_id = t.id and p.user_id = t.user_id
join public.ledger_accounts la
  on la.id = p.ledger_account_id and la.user_id = t.user_id
left join public.categories c
  on c.ledger_account_id = la.id and c.user_id = t.user_id
where t.deleted_at is null
group by t.user_id, date_trunc('month', t.txn_date)::date;

comment on column public.month_summary.to_savings is
  'Net money moved into accounts marked counts_as_savings this month. Not spending.';
