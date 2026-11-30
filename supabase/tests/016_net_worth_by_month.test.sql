-- Month-end net worth = accounts marked as savings (0024). The salary
-- account and cards are never part of it.

begin;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password)
values ('d7777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'worth@test.local', 'x'),
       ('d7777778-7777-7777-7777-777777777777', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'other@test.local', 'x');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d7777777-7777-7777-7777-777777777777"}';

insert into public.ledger_accounts (id, user_id, account_class, name, counts_as_savings) values
  ('55550001-0000-0000-0000-000000000001', 'd7777777-7777-7777-7777-777777777777', 'ASSET',     'Salary account', false),
  ('55550002-0000-0000-0000-000000000002', 'd7777777-7777-7777-7777-777777777777', 'ASSET',     'Emergency fund', true),
  ('55550003-0000-0000-0000-000000000003', 'd7777777-7777-7777-7777-777777777777', 'LIABILITY', 'Card', false),
  ('55550004-0000-0000-0000-000000000004', 'd7777777-7777-7777-7777-777777777777', 'EXPENSE',   'Food', false),
  ('55550005-0000-0000-0000-000000000005', 'd7777777-7777-7777-7777-777777777777', 'INCOME',    'Salary', false);

create or replace function pg_temp.nw(m date) returns bigint language sql stable as $f$
  select coalesce((select net_worth from public.net_worth_by_month where period_month = m), 0);
$f$;

-- September: salary ₹1,00,000 into the bank.
select public.post_transaction($$ {"txn_date":"2026-09-05","type":"income","postings":[
  {"ledger_account_id":"55550001-0000-0000-0000-000000000001","amount":10000000},
  {"ledger_account_id":"55550005-0000-0000-0000-000000000005","amount":-10000000}]} $$::jsonb);
-- and ₹30,000 moved to savings: no change to net worth.
select public.post_transaction($$ {"txn_date":"2026-09-06","type":"transfer","postings":[
  {"ledger_account_id":"55550002-0000-0000-0000-000000000002","amount":3000000},
  {"ledger_account_id":"55550001-0000-0000-0000-000000000001","amount":-3000000}]} $$::jsonb);
select is(pg_temp.nw('2026-09-01'), 3000000::bigint, 'salary does not count; ₹30,000 moved to the fund does');

-- November: ₹5,000 dinner on the card leaves it alone (cards are day-to-day money).
select public.post_transaction($$ {"txn_date":"2026-11-10","type":"cc_purchase","postings":[
  {"ledger_account_id":"55550004-0000-0000-0000-000000000004","amount":500000},
  {"ledger_account_id":"55550003-0000-0000-0000-000000000003","amount":-500000}]} $$::jsonb);
select is(pg_temp.nw('2026-10-01'), 3000000::bigint, 'a quiet month carries the balance');
select is(pg_temp.nw('2026-11-01'), 3000000::bigint, 'spending on the card does not move it');

-- Paying the card bill from the bank changes nothing.
select public.post_transaction($$ {"txn_date":"2026-11-20","type":"cc_repayment","postings":[
  {"ledger_account_id":"55550003-0000-0000-0000-000000000003","amount":500000},
  {"ledger_account_id":"55550001-0000-0000-0000-000000000001","amount":-500000}]} $$::jsonb);
select is(pg_temp.nw('2026-11-01'), 3000000::bigint, 'paying the card bill from salary does not move it');

-- An entry dated after today's month (the UTC clock lags India on the 1st) still shows.
select public.post_transaction($$ {"txn_date":"2099-01-05","type":"transfer","postings":[
  {"ledger_account_id":"55550002-0000-0000-0000-000000000002","amount":100000},
  {"ledger_account_id":"55550001-0000-0000-0000-000000000001","amount":-100000}]} $$::jsonb);
select is(pg_temp.nw('2099-01-01'), 3100000::bigint, 'a month ahead of the database clock still gets its row');
select public.delete_transaction((select id from public.transactions where txn_date = '2099-01-05'));

-- A deleted transaction no longer counts.
select public.delete_transaction((select id from public.transactions where type = 'transfer' and txn_date = '2026-09-06'));
select is(pg_temp.nw('2026-09-01'), 0::bigint, 'deleted transactions are ignored');

-- Another user sees nothing of it.
set local request.jwt.claims = '{"sub":"d7777778-7777-7777-7777-777777777777"}';
select is((select count(*)::int from public.net_worth_by_month), 0, 'another user sees no rows');

select * from finish();
rollback;
