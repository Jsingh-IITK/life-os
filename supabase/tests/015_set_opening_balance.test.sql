-- Setting an opening balance replaces it; it never adds another.

begin;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password)
values ('d6666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'opener@test.local', 'x');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d6666666-6666-6666-6666-666666666666"}';

insert into public.ledger_accounts (id, user_id, account_class, name) values
  ('44440001-0000-0000-0000-000000000001', 'd6666666-6666-6666-6666-666666666666', 'ASSET',   'Emergency fund'),
  ('44440002-0000-0000-0000-000000000002', 'd6666666-6666-6666-6666-666666666666', 'ASSET',   'Salary account'),
  ('44440003-0000-0000-0000-000000000003', 'd6666666-6666-6666-6666-666666666666', 'EQUITY',  'Opening balance'),
  ('44440004-0000-0000-0000-000000000004', 'd6666666-6666-6666-6666-666666666666', 'EXPENSE', 'Groceries');

create or replace function pg_temp.ef() returns bigint language sql stable as $f$
  select coalesce(sum(p.amount), 0)::bigint from public.postings p
  join public.transactions t on t.id = p.transaction_id
  where t.deleted_at is null and p.ledger_account_id = '44440001-0000-0000-0000-000000000001';
$f$;

select public.set_opening_balance('44440001-0000-0000-0000-000000000001', 11000000, '2026-11-01');
select is(pg_temp.ef(), 11000000::bigint, 'the first opening balance is ₹1,10,000');

select public.set_opening_balance('44440001-0000-0000-0000-000000000001', 9000000, '2026-11-01');
select is(pg_temp.ef(), 9000000::bigint, 'setting ₹90,000 replaces it, not ₹2,00,000');

select is(
  (select count(*)::int from public.transactions where type = 'opening_balance' and deleted_at is null),
  1, 'one live opening entry');

-- Activity after opening is kept when the opening balance changes.
select public.post_transaction($$ {"txn_date":"2026-11-10","type":"transfer","postings":[
  {"ledger_account_id":"44440001-0000-0000-0000-000000000001","amount":1000000},
  {"ledger_account_id":"44440002-0000-0000-0000-000000000002","amount":-1000000}]} $$::jsonb);
select public.set_opening_balance('44440001-0000-0000-0000-000000000001', 8000000, '2026-11-01');
select is(pg_temp.ef(), 9000000::bigint, '₹80,000 opening plus the ₹10,000 moved in since');

select public.set_opening_balance('44440001-0000-0000-0000-000000000001', 0, '2026-11-01');
select is(pg_temp.ef(), 1000000::bigint, 'zero clears the opening balance');

select throws_ok(
  $$ select public.set_opening_balance('44440004-0000-0000-0000-000000000004', 100, '2026-11-01') $$,
  'P0002', null, 'a spending category has no opening balance');

select * from finish();
rollback;
