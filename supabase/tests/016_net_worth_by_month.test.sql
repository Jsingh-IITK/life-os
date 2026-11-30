-- Month-end net worth from the ledger: transfers and card repayments do not
-- move it, card spending lowers it, quiet months carry the balance forward.

begin;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password)
values ('d7777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'worth@test.local', 'x'),
       ('d7777778-7777-7777-7777-777777777777', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'other@test.local', 'x');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d7777777-7777-7777-7777-777777777777"}';

insert into public.ledger_accounts (id, user_id, account_class, name) values
  ('55550001-0000-0000-0000-000000000001', 'd7777777-7777-7777-7777-777777777777', 'ASSET',     'Bank'),
  ('55550002-0000-0000-0000-000000000002', 'd7777777-7777-7777-7777-777777777777', 'ASSET',     'Savings'),
  ('55550003-0000-0000-0000-000000000003', 'd7777777-7777-7777-7777-777777777777', 'LIABILITY', 'Card'),
  ('55550004-0000-0000-0000-000000000004', 'd7777777-7777-7777-7777-777777777777', 'EXPENSE',   'Food'),
  ('55550005-0000-0000-0000-000000000005', 'd7777777-7777-7777-7777-777777777777', 'INCOME',    'Salary');

create or replace function pg_temp.nw(m date) returns bigint language sql stable as $f$
  select net_worth from public.net_worth_by_month where period_month = m;
$f$;

-- September: salary ₹1,00,000 into the bank.
select public.post_transaction($$ {"txn_date":"2026-09-05","type":"income","postings":[
  {"ledger_account_id":"55550001-0000-0000-0000-000000000001","amount":10000000},
  {"ledger_account_id":"55550005-0000-0000-0000-000000000005","amount":-10000000}]} $$::jsonb);
-- and ₹30,000 moved to savings: no change to net worth.
select public.post_transaction($$ {"txn_date":"2026-09-06","type":"transfer","postings":[
  {"ledger_account_id":"55550002-0000-0000-0000-000000000002","amount":3000000},
  {"ledger_account_id":"55550001-0000-0000-0000-000000000001","amount":-3000000}]} $$::jsonb);
select is(pg_temp.nw('2026-09-01'), 10000000::bigint, 'salary raises net worth; a transfer does not');

-- November: ₹5,000 dinner on the card lowers it.
select public.post_transaction($$ {"txn_date":"2026-11-10","type":"cc_purchase","postings":[
  {"ledger_account_id":"55550004-0000-0000-0000-000000000004","amount":500000},
  {"ledger_account_id":"55550003-0000-0000-0000-000000000003","amount":-500000}]} $$::jsonb);
select is(pg_temp.nw('2026-10-01'), 10000000::bigint, 'a quiet month carries the balance');
select is(pg_temp.nw('2026-11-01'), 9500000::bigint, 'spending on the card lowers it');

-- Paying the card bill from the bank changes nothing.
select public.post_transaction($$ {"txn_date":"2026-11-20","type":"cc_repayment","postings":[
  {"ledger_account_id":"55550003-0000-0000-0000-000000000003","amount":500000},
  {"ledger_account_id":"55550001-0000-0000-0000-000000000001","amount":-500000}]} $$::jsonb);
select is(pg_temp.nw('2026-11-01'), 9500000::bigint, 'paying the card does not move net worth');

-- A deleted transaction no longer counts.
select public.delete_transaction((select id from public.transactions where type = 'income'));
select is(pg_temp.nw('2026-09-01'), 0::bigint, 'deleted transactions are ignored');

-- Another user sees nothing of it.
set local request.jwt.claims = '{"sub":"d7777778-7777-7777-7777-777777777777"}';
select is((select count(*)::int from public.net_worth_by_month), 0, 'another user sees no rows');

select * from finish();
rollback;
