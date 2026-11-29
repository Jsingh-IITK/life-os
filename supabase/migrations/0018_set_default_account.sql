-- 0018 — Choosing the default account.
--
-- A partial unique index allows one default per user, so moving the flag is
-- two writes (clear the old, set the new) that must happen together: done
-- from the client, a failure between them leaves no default at all. Here it
-- is one transaction.
--
-- The default is the account the assistant pre-selects when the user does
-- not say how they paid. It is the user's choice; nothing sets it for them.
-- SECURITY INVOKER in public; calls nothing in app_private (CLAUDE.md rule 6).

create or replace function public.set_default_account(p_ledger_account_id uuid)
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

  -- Only a bank, cash or card account can be a default: something money is
  -- paid from. RLS hides other users' accounts, so "not found" covers both.
  if not exists (
    select 1
    from public.financial_accounts fa
    join public.ledger_accounts la on la.id = fa.ledger_account_id and la.user_id = fa.user_id
    where fa.user_id = uid and fa.ledger_account_id = p_ledger_account_id and not la.is_archived
  ) then
    raise exception 'account not found' using errcode = 'no_data_found';
  end if;

  update public.financial_accounts
  set is_default = false
  where user_id = uid and is_default and ledger_account_id <> p_ledger_account_id;

  update public.financial_accounts
  set is_default = true
  where user_id = uid and ledger_account_id = p_ledger_account_id;
end;
$$;

comment on function public.set_default_account is
  'Makes one bank, cash or card account the default, atomically. The '
  'assistant pre-selects it when the user does not say how they paid.';

revoke all on function public.set_default_account(uuid) from public, anon;
grant execute on function public.set_default_account(uuid) to authenticated;
