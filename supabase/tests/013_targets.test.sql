-- Savings goals and the emergency fund: the user's own figures, one fund per
-- user, and never another user's account.

begin;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password)
values
  ('fddddd01-dddd-dddd-dddd-dddddddddddd', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'saver@test.local', 'x'),
  ('fddddd02-dddd-dddd-dddd-dddddddddddd', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'snoop@test.local', 'x');

select ok(
  not has_function_privilege('anon', 'public.set_emergency_fund(uuid, bigint)', 'execute'),
  'anon cannot set an emergency fund'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"fddddd01-dddd-dddd-dddd-dddddddddddd"}';
select public.onboard_finance('{"with_card": true, "with_cash": true}'::jsonb);

select set_config('test.bank', (select fa.ledger_account_id::text from public.financial_accounts fa
  join public.ledger_accounts la on la.id = fa.ledger_account_id
  where la.account_class = 'ASSET' and fa.account_type = 'bank' limit 1), true);
select set_config('test.cash', (select fa.ledger_account_id::text from public.financial_accounts fa
  where fa.account_type = 'cash' limit 1), true);
select set_config('test.card', (select fa.ledger_account_id::text from public.financial_accounts fa
  join public.ledger_accounts la on la.id = fa.ledger_account_id where la.account_class = 'LIABILITY' limit 1), true);

select lives_ok(
  $$ insert into public.budgets (user_id, period_month, savings_target)
     values ('fddddd01-dddd-dddd-dddd-dddddddddddd', '2026-11-01', 5000000) $$,
  'a month can carry a savings goal'
);

select throws_ok(
  $$ update public.budgets set savings_target = -1 $$,
  '23514', null,
  'a savings goal cannot be negative'
);

select lives_ok(
  $$ select public.set_emergency_fund(current_setting('test.bank')::uuid, 30000000) $$,
  'a bank account can be the emergency fund'
);

select public.set_emergency_fund(current_setting('test.cash')::uuid, 20000000);

select is(
  (select count(*)::int from public.financial_accounts where designation = 'emergency_fund'),
  1,
  'moving the fund leaves exactly one'
);

select throws_ok(
  $$ select public.set_emergency_fund(current_setting('test.card')::uuid, 100) $$,
  'P0002', null,
  'a card cannot be an emergency fund'
);

-- Another user can neither see nor take over the fund.
set local request.jwt.claims = '{"sub":"fddddd02-dddd-dddd-dddd-dddddddddddd"}';

select throws_ok(
  $$ select public.set_emergency_fund(current_setting('test.cash')::uuid, 1) $$,
  'P0002', null,
  'another user''s account is not found'
);

select is(
  (select count(*)::int from public.financial_accounts where designation = 'emergency_fund'),
  0,
  'another user cannot see the fund'
);

select * from finish();
rollback;
