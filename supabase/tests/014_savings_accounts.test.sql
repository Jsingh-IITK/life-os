-- Saved = net money moved into accounts the user marked as savings.
-- A transfer in counts, a transfer back out counts against it, a move between
-- two savings accounts is zero, and an opening balance is not saving.
-- None of it is spending.

begin;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password)
values ('d5555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'saver2@test.local', 'x');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d5555555-5555-5555-5555-555555555555"}';

insert into public.ledger_accounts (id, user_id, account_class, name, counts_as_savings) values
  ('33330001-0000-0000-0000-000000000001', 'd5555555-5555-5555-5555-555555555555', 'ASSET',   'Salary account', false),
  ('33330002-0000-0000-0000-000000000002', 'd5555555-5555-5555-5555-555555555555', 'ASSET',   'Savings',        true),
  ('33330003-0000-0000-0000-000000000003', 'd5555555-5555-5555-5555-555555555555', 'ASSET',   'FD',             true),
  ('33330004-0000-0000-0000-000000000004', 'd5555555-5555-5555-5555-555555555555', 'EXPENSE', 'Groceries',      false),
  ('33330005-0000-0000-0000-000000000005', 'd5555555-5555-5555-5555-555555555555', 'EQUITY',  'Opening',        false);

create or replace function pg_temp.saved() returns bigint language sql stable as $f$
  select coalesce((select to_savings from public.month_summary where period_month='2026-11-01'), 0);
$f$;
create or replace function pg_temp.spent() returns bigint language sql stable as $f$
  select coalesce((select expenses from public.month_summary where period_month='2026-11-01'), 0);
$f$;

select throws_ok(
  $$ insert into public.ledger_accounts (user_id, account_class, name, counts_as_savings)
     values ('d5555555-5555-5555-5555-555555555555', 'EXPENSE', 'Not savings', true) $$,
  '23514', null,
  'only an asset account can count as savings'
);

select public.post_transaction($$ {"txn_date":"2026-11-01","type":"opening_balance","postings":[
  {"ledger_account_id":"33330002-0000-0000-0000-000000000002","amount":10000000},
  {"ledger_account_id":"33330005-0000-0000-0000-000000000005","amount":-10000000}]} $$::jsonb);
select is(pg_temp.saved(), 0::bigint, 'an opening balance is not money saved this month');

select public.post_transaction($$ {"txn_date":"2026-11-02","type":"transfer","postings":[
  {"ledger_account_id":"33330002-0000-0000-0000-000000000002","amount":3000000},
  {"ledger_account_id":"33330001-0000-0000-0000-000000000001","amount":-3000000}]} $$::jsonb);
select is(pg_temp.saved(), 3000000::bigint, 'moving ₹30,000 from salary to savings is ₹30,000 saved');
select is(pg_temp.spent(), 0::bigint, 'and it is not spending');

select public.post_transaction($$ {"txn_date":"2026-11-03","type":"transfer","postings":[
  {"ledger_account_id":"33330003-0000-0000-0000-000000000003","amount":1000000},
  {"ledger_account_id":"33330002-0000-0000-0000-000000000002","amount":-1000000}]} $$::jsonb);
select is(pg_temp.saved(), 3000000::bigint, 'savings to FD is a move within savings: no change');

select public.post_transaction($$ {"txn_date":"2026-11-04","type":"transfer","postings":[
  {"ledger_account_id":"33330001-0000-0000-0000-000000000001","amount":500000},
  {"ledger_account_id":"33330002-0000-0000-0000-000000000002","amount":-500000}]} $$::jsonb);
select is(pg_temp.saved(), 2500000::bigint, 'moving ₹5,000 back out counts against it');

select public.post_transaction($$ {"txn_date":"2026-11-05","type":"expense","postings":[
  {"ledger_account_id":"33330004-0000-0000-0000-000000000004","amount":200000},
  {"ledger_account_id":"33330002-0000-0000-0000-000000000002","amount":-200000}]} $$::jsonb);
select is(pg_temp.saved(), 2300000::bigint, 'spending straight from savings draws it down');
select is(pg_temp.spent(), 200000::bigint, 'and that purchase is spending, once');

select * from finish();
rollback;
