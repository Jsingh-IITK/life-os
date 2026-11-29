-- 0019 — Targets: a monthly savings goal, and an emergency fund to build.
--
-- Both are the user's own figures. Nothing here defaults a target (CLAUDE.md
-- rule 8): a null target means "not set", and the app asks for one.
--
-- What counts as saved is not stored: it is month_summary's income minus
-- spending, derived from the ledger like every other actual. Only the goal
-- lives here, next to the month's budget it belongs to.

alter table public.budgets
  add column savings_target public.paise
    constraint savings_target_not_negative check (savings_target >= 0);

comment on column public.budgets.savings_target is
  'What the user means to save this month. Null = not set. The actual is derived (month_summary.saved).';

-- The emergency fund is a designation of an existing account (PRD: never an
-- additional asset), so its balance is that account's balance. The target
-- sits beside the designation it gives meaning to.
alter table public.financial_accounts
  add column target public.paise
    constraint target_not_negative check (target >= 0);

comment on column public.financial_accounts.target is
  'Goal balance for a designated fund (e.g. the emergency fund). Null = not set.';

-- One emergency fund per user: "the" fund must be unambiguous.
create unique index financial_accounts_one_emergency_fund
  on public.financial_accounts (user_id)
  where designation = 'emergency_fund';

-- Moving the designation is two writes (clear the old, mark the new); done
-- here so a failure between them cannot leave two funds or none.
-- SECURITY INVOKER in public; calls nothing in app_private (CLAUDE.md rule 6).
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

  -- Only the caller's own bank or cash account. RLS hides other users'
  -- accounts, so "not found" covers both.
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
end;
$$;

comment on function public.set_emergency_fund is
  'Marks one of the caller''s bank or cash accounts as the emergency fund, with its target, atomically.';

revoke all on function public.set_emergency_fund(uuid, bigint) from public, anon;
grant execute on function public.set_emergency_fund(uuid, bigint) to authenticated;
