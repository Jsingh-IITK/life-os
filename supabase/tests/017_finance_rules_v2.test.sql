-- Finance rules v2 (0024): Saved leaves out gains kept in savings (F-34),
-- the emergency fund is always savings (F-12), and day-to-day accounts can't
-- be savings (F-11).

begin;
select plan(11);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password)
values ('d8888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'rules@test.local', 'x');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d8888888-8888-8888-8888-888888888888"}';

insert into public.ledger_accounts (id, user_id, account_class, name, counts_as_savings) values
  ('66660001-0000-0000-0000-000000000001', 'd8888888-8888-8888-8888-888888888888', 'ASSET',  'Salary account', false),
  ('66660002-0000-0000-0000-000000000002', 'd8888888-8888-8888-8888-888888888888', 'ASSET',  'Emergency fund', false),
  ('66660003-0000-0000-0000-000000000003', 'd8888888-8888-8888-8888-888888888888', 'ASSET',  'Mutual fund', true),
  ('66660004-0000-0000-0000-000000000004', 'd8888888-8888-8888-8888-888888888888', 'ASSET',  'Spending account', false),
  ('66660005-0000-0000-0000-000000000005', 'd8888888-8888-8888-8888-888888888888', 'INCOME', 'Salary', false),
  ('66660006-0000-0000-0000-000000000006', 'd8888888-8888-8888-8888-888888888888', 'INCOME', 'Realized gains', false);

insert into public.categories (ledger_account_id, user_id, is_lifestyle) values
  ('66660005-0000-0000-0000-000000000005', 'd8888888-8888-8888-8888-888888888888', true),
  ('66660006-0000-0000-0000-000000000006', 'd8888888-8888-8888-8888-888888888888', false);

insert into public.financial_accounts (ledger_account_id, user_id, account_type, is_default) values
  ('66660001-0000-0000-0000-000000000001', 'd8888888-8888-8888-8888-888888888888', 'bank', false),
  ('66660002-0000-0000-0000-000000000002', 'd8888888-8888-8888-8888-888888888888', 'bank', false),
  ('66660004-0000-0000-0000-000000000004', 'd8888888-8888-8888-8888-888888888888', 'bank', true);

create or replace function pg_temp.saved() returns bigint language sql stable as $f$
  select coalesce((select to_savings from public.month_summary where period_month = '2026-12-01'), 0);
$f$;

-- Salary lands in the salary account.
select public.post_transaction($$ {"txn_date":"2026-12-01","type":"income","postings":[
  {"ledger_account_id":"66660001-0000-0000-0000-000000000001","amount":10000000},
  {"ledger_account_id":"66660005-0000-0000-0000-000000000005","amount":-10000000}]} $$::jsonb);
select is(public.main_income_account('d8888888-8888-8888-8888-888888888888'),
  '66660001-0000-0000-0000-000000000001'::uuid, 'income usually lands in the salary account');

-- F-12: choosing the emergency fund marks it as savings.
select public.set_emergency_fund('66660002-0000-0000-0000-000000000002', 30000000);
select ok((select counts_as_savings from public.ledger_accounts where id = '66660002-0000-0000-0000-000000000002'),
  'the emergency fund is marked as savings');
select throws_ok(
  $$ update public.ledger_accounts set counts_as_savings = false where id = '66660002-0000-0000-0000-000000000002' $$,
  '23514', 'The emergency fund always counts as savings.', 'the emergency fund cannot be unmarked');

-- F-11: day-to-day accounts can't be savings.
select throws_ok(
  $$ update public.ledger_accounts set counts_as_savings = true where id = '66660004-0000-0000-0000-000000000004' $$,
  '23514', null, 'the default account cannot be savings');
select throws_ok(
  $$ update public.ledger_accounts set counts_as_savings = true where id = '66660001-0000-0000-0000-000000000001' $$,
  '23514', null, 'the account income lands in cannot be savings');
select throws_ok(
  $$ update public.financial_accounts set is_default = true where ledger_account_id = '66660002-0000-0000-0000-000000000002' $$,
  '23514', null, 'a savings account cannot become the default');

-- F-34: ₹15,000 salary → EF is saved.
select public.post_transaction($$ {"txn_date":"2026-12-02","type":"transfer","postings":[
  {"ledger_account_id":"66660002-0000-0000-0000-000000000002","amount":1500000},
  {"ledger_account_id":"66660001-0000-0000-0000-000000000001","amount":-1500000}]} $$::jsonb);
select is(pg_temp.saved(), 1500000::bigint, 'moving ₹15,000 into the fund is saved');

-- MF bought at ₹10,000 from salary: saved ₹10,000 more.
select public.post_transaction($$ {"txn_date":"2026-12-03","type":"investment_buy","postings":[
  {"ledger_account_id":"66660003-0000-0000-0000-000000000003","amount":1000000},
  {"ledger_account_id":"66660001-0000-0000-0000-000000000001","amount":-1000000}]} $$::jsonb);
select is(pg_temp.saved(), 2500000::bigint, 'buying an investment from salary is saved');

-- Sold for ₹12,000 with the cash kept in the fund: the ₹2,000 gain is not Saved.
select public.post_transaction($$ {"txn_date":"2026-12-04","type":"investment_sell","postings":[
  {"ledger_account_id":"66660002-0000-0000-0000-000000000002","amount":1200000},
  {"ledger_account_id":"66660003-0000-0000-0000-000000000003","amount":-1000000},
  {"ledger_account_id":"66660006-0000-0000-0000-000000000006","amount":-200000}]} $$::jsonb);
select is(pg_temp.saved(), 2500000::bigint, 'a gain kept in savings does not count as saved');
select is((select net_worth from public.net_worth_by_month where period_month = '2026-12-01'), 2700000::bigint,
  'net worth = saved + the gain kept in savings');
select is((select realized_gains from public.month_summary where period_month = '2026-12-01'), 200000::bigint,
  'the gain is still reported as a realised gain');

select * from finish();
rollback;
