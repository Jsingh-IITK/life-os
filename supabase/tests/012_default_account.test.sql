-- The default account moves atomically, and only between the caller's own
-- payment accounts.

begin;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password)
values
  ('ecccccc1-cccc-cccc-cccc-cccccccccccc', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'chooser@test.local', 'x'),
  ('ecccccc2-cccc-cccc-cccc-cccccccccccc', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'meddler@test.local', 'x');

select ok(
  not has_function_privilege('anon', 'public.set_default_account(uuid)', 'execute'),
  'anon cannot change a default account'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"ecccccc1-cccc-cccc-cccc-cccccccccccc"}';
select public.onboard_finance('{"with_card": true}'::jsonb);

select set_config('test.bank', (select fa.ledger_account_id::text from public.financial_accounts fa
  join public.ledger_accounts la on la.id = fa.ledger_account_id where la.account_class = 'ASSET' limit 1), true);
select set_config('test.card', (select fa.ledger_account_id::text from public.financial_accounts fa
  join public.ledger_accounts la on la.id = fa.ledger_account_id where la.account_class = 'LIABILITY' limit 1), true);
select set_config('test.category', (select id::text from public.ledger_accounts
  where account_class = 'EXPENSE' limit 1), true);

select lives_ok(
  $$ select public.set_default_account(current_setting('test.card')::uuid) $$,
  'a card can be made the default'
);

select lives_ok(
  $$ select public.set_default_account(current_setting('test.bank')::uuid) $$,
  'the default can move to a bank account'
);

select is(
  (select string_agg(ledger_account_id::text, ',') from public.financial_accounts where is_default),
  current_setting('test.bank'),
  'exactly one default remains, and it is the new one'
);

select lives_ok(
  $$ select public.set_default_account(current_setting('test.bank')::uuid) $$,
  'making the current default the default again is harmless'
);

select throws_ok(
  $$ select public.set_default_account(current_setting('test.category')::uuid) $$,
  'P0002', null,
  'a spending category cannot be a default account'
);

set local request.jwt.claims = '{"sub":"ecccccc2-cccc-cccc-cccc-cccccccccccc"}';

select throws_ok(
  $$ select public.set_default_account(current_setting('test.card')::uuid) $$,
  'P0002', null,
  'another user cannot change someone else''s default'
);

set local request.jwt.claims = '{"sub":"ecccccc1-cccc-cccc-cccc-cccccccccccc"}';

select is(
  (select ledger_account_id::text from public.financial_accounts where is_default),
  current_setting('test.bank'),
  'the other user''s attempt changed nothing'
);

select * from finish();
rollback;
