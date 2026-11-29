-- 0021 — An account has one opening balance, and setting it replaces it.
--
-- Until now each "Set opening balance" posted another opening entry, so
-- entering ₹90,000 on an account that already opened at ₹1,10,000 left it at
-- ₹2,00,000. The opening balance is a single fact about an account ("what it
-- held before you started tracking"), so setting it now retires the earlier
-- opening entries (soft delete, audited like any deletion) and posts one new
-- entry. Everything recorded since is untouched.
--
-- SECURITY INVOKER in public; calls only public functions (CLAUDE.md rule 6),
-- and RLS scopes every read and write to the caller.

create or replace function public.set_opening_balance(
  p_ledger_account_id uuid,
  p_amount bigint,
  p_date date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  equity uuid;
  old_id uuid;
  new_id uuid := null;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = 'insufficient_privilege';
  end if;

  if not exists (
    select 1 from public.ledger_accounts
    where id = p_ledger_account_id and user_id = uid and account_class in ('ASSET', 'LIABILITY')
  ) then
    raise exception 'account not found' using errcode = 'no_data_found';
  end if;

  select id into equity from public.ledger_accounts
  where user_id = uid and account_class = 'EQUITY'
  order by created_at
  limit 1;
  if equity is null then
    raise exception 'no opening-balance account' using errcode = 'no_data_found';
  end if;

  for old_id in
    select distinct t.id
    from public.transactions t
    join public.postings p on p.transaction_id = t.id and p.user_id = t.user_id
    where t.user_id = uid and t.type = 'opening_balance' and t.deleted_at is null
      and p.ledger_account_id = p_ledger_account_id
  loop
    perform public.delete_transaction(old_id);
  end loop;

  if p_amount is not null and p_amount <> 0 then
    new_id := public.post_transaction(jsonb_build_object(
      'txn_date', p_date,
      'type', 'opening_balance',
      'description', 'Opening balance',
      'postings', jsonb_build_array(
        jsonb_build_object('ledger_account_id', p_ledger_account_id, 'amount', p_amount),
        jsonb_build_object('ledger_account_id', equity, 'amount', -p_amount)
      )
    ));
  end if;

  return new_id;
end;
$$;

comment on function public.set_opening_balance is
  'Replaces an account''s opening balance: retires earlier opening entries and posts one new one, atomically. '
  'Amount is debit-positive (a liability owed is negative). Zero or null clears it.';

revoke all on function public.set_opening_balance(uuid, bigint, date) from public, anon;
grant execute on function public.set_opening_balance(uuid, bigint, date) to authenticated;
