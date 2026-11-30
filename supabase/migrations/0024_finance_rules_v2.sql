-- Finance rules v2 (docs/FINANCE_LOGIC.md, 1 Dec 2026).
--
-- F-41  Net worth = the balances of accounts marked ✓ Savings. Cards and the
--       day-to-day accounts are left out; card dues are shown beside it.
-- F-34  Saved leaves out realised gains that stay inside savings, so the
--       savings rate is never inflated by them (gains are not Income either).
--       Net worth change = Saved + gains kept in savings + opening balances.
-- F-12  The emergency fund always counts as savings.
-- F-11  The default account and the account income usually lands in cannot
--       be marked as savings: they are day-to-day money.

-- ---------------------------------------------------------------------------
-- Where income usually lands: the asset account that received the most
-- income transactions (most recent wins a tie). NULL before any income.
-- SECURITY INVOKER: reads through the caller's own RLS.
create or replace function public.main_income_account(p_user_id uuid)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select p.ledger_account_id
  from public.transactions t
  join public.postings p on p.transaction_id = t.id and p.user_id = t.user_id
  join public.ledger_accounts la on la.id = p.ledger_account_id and la.user_id = p.user_id
  where t.user_id = p_user_id
    and t.deleted_at is null
    and t.type = 'income'
    and la.account_class = 'ASSET'
    and p.amount > 0
  group by p.ledger_account_id
  order by count(*) desc, max(t.txn_date) desc, p.ledger_account_id
  limit 1;
$$;

comment on function public.main_income_account is
  'The asset account income usually lands in (most income transactions). Used for savings moves and the savings-flag rule.';

grant execute on function public.main_income_account(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Savings flag rules, enforced in the database so every client obeys them.
create or replace function public.guard_counts_as_savings()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.counts_as_savings is not distinct from old.counts_as_savings then
    return new;
  end if;

  if not new.counts_as_savings and exists (
    select 1 from public.financial_accounts fa
    where fa.user_id = new.user_id and fa.ledger_account_id = new.id and fa.designation = 'emergency_fund'
  ) then
    raise exception 'The emergency fund always counts as savings.' using errcode = 'check_violation';
  end if;

  if new.counts_as_savings then
    if exists (
      select 1 from public.financial_accounts fa
      where fa.user_id = new.user_id and fa.ledger_account_id = new.id and fa.is_default
    ) then
      raise exception 'Your default account is day-to-day money, so it can''t count as savings.'
        using errcode = 'check_violation';
    end if;
    if new.id = public.main_income_account(new.user_id) then
      raise exception 'Your income lands in this account, so it''s day-to-day money and can''t count as savings.'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

create trigger guard_counts_as_savings
  before update of counts_as_savings on public.ledger_accounts
  for each row execute function public.guard_counts_as_savings();

-- Making a savings account the default would put savings in day-to-day use.
create or replace function public.guard_default_not_savings()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.is_default and not coalesce(old.is_default, false) and exists (
    select 1 from public.ledger_accounts la
    where la.user_id = new.user_id and la.id = new.ledger_account_id and la.counts_as_savings
  ) then
    raise exception 'A savings account can''t be the default. Untick ✓ Savings first.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger guard_default_not_savings
  before insert or update of is_default on public.financial_accounts
  for each row execute function public.guard_default_not_savings();

-- ---------------------------------------------------------------------------
-- F-12: choosing an emergency fund also marks it as savings.
create or replace function public.set_emergency_fund(p_ledger_account_id uuid, p_target bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = 'insufficient_privilege';
  end if;
  if p_target is not null and p_target < 0 then
    raise exception 'target cannot be negative' using errcode = 'check_violation';
  end if;

  if not exists (
    select 1
    from public.financial_accounts fa
    join public.ledger_accounts la on la.id = fa.ledger_account_id and la.user_id = fa.user_id
    where fa.user_id = uid and fa.ledger_account_id = p_ledger_account_id
      and la.account_class = 'ASSET' and not la.is_archived
  ) then
    raise exception 'account not found' using errcode = 'no_data_found';
  end if;

  update public.financial_accounts
  set designation = 'general', target = null
  where user_id = uid and designation = 'emergency_fund' and ledger_account_id <> p_ledger_account_id;

  update public.financial_accounts
  set designation = 'emergency_fund', target = p_target
  where user_id = uid and ledger_account_id = p_ledger_account_id;

  update public.ledger_accounts
  set counts_as_savings = true
  where user_id = uid and id = p_ledger_account_id and not counts_as_savings;
end;
$$;

-- Existing emergency funds become savings (skipped where that would break F-11).
update public.ledger_accounts la
set counts_as_savings = true
from public.financial_accounts fa
where fa.ledger_account_id = la.id and fa.user_id = la.user_id
  and fa.designation = 'emergency_fund' and not fa.is_default
  and not la.counts_as_savings
  and la.id is distinct from public.main_income_account(la.user_id);

-- ---------------------------------------------------------------------------
-- F-41: net worth counts savings accounts only.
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
  'Month-end net worth: the balances of accounts marked counts_as_savings. Cards and day-to-day accounts are left out.';

-- ---------------------------------------------------------------------------
-- F-34: Saved = money crossing into savings, gains kept in savings left out.
-- Worked per transaction: for an investment sale whose cash lands in a
-- savings account, the realised gain is subtracted from the savings movement.
create or replace view public.month_summary
with (security_invoker = true)
as
with per_txn as (
  select
    t.user_id,
    t.id,
    t.type,
    date_trunc('month', t.txn_date)::date as period_month,
    coalesce(sum(p.amount) filter (
        where la.account_class = 'INCOME' and coalesce(c.is_lifestyle, true)), 0) as income_raw,
    coalesce(sum(p.amount) filter (where la.account_class = 'EXPENSE'), 0) as expense_raw,
    coalesce(sum(p.amount) filter (
        where la.account_class = 'INCOME' and coalesce(c.is_lifestyle, true) = false), 0) as gains_raw,
    coalesce(sum(p.amount) filter (where la.counts_as_savings), 0) as savings_raw,
    coalesce(bool_or(la.counts_as_savings and la.account_class = 'ASSET' and p.amount > 0), false) as cash_into_savings
  from public.transactions t
  join public.postings p
    on p.transaction_id = t.id and p.user_id = t.user_id
  join public.ledger_accounts la
    on la.id = p.ledger_account_id and la.user_id = t.user_id
  left join public.categories c
    on c.ledger_account_id = la.id and c.user_id = t.user_id
  where t.deleted_at is null
  group by t.user_id, t.id, t.type, date_trunc('month', t.txn_date)::date
)
select
  user_id,
  period_month,
  (-sum(income_raw))::bigint as income,
  sum(expense_raw)::bigint as expenses,
  (-sum(gains_raw))::bigint as realized_gains,
  count(*)::integer as transaction_count,
  -- gains_raw is negative for a gain (income is credit), so adding it
  -- subtracts the gain from the savings movement.
  coalesce(sum(
    case
      when type in ('opening_balance', 'adjustment') then 0
      when type = 'investment_sell' and cash_into_savings then savings_raw + gains_raw
      else savings_raw
    end
  ), 0)::bigint as to_savings
from per_txn
group by user_id, period_month;

comment on column public.month_summary.to_savings is
  'Net money moved into accounts marked counts_as_savings this month, realised gains kept in savings left out. Not spending.';
