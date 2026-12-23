-- Regression tests for 0025_chargily_billing.sql (Chargily billing DB foundation).
-- Run locally with: supabase test db
begin;
select plan(70);

-- Tables / RLS shape
select has_table('public', 'store_payments', 'store_payments table exists');
select has_table('public', 'billing_anomalies', 'billing_anomalies table exists');
select ok((select relrowsecurity from pg_class where oid = 'public.store_payments'::regclass),
  'store_payments has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.billing_anomalies'::regclass),
  'billing_anomalies has RLS enabled');
select policies_are('public', 'store_payments', array['Sellers read own payment history'],
  'store_payments has only seller-read policy');
select policies_are('public', 'billing_anomalies', array[]::text[],
  'billing_anomalies has no anon/authenticated policies');

-- Privileges
select ok(has_column_privilege('authenticated', 'public.store_payments', 'id', 'SELECT'),
  'authenticated can read safe payment id column');
select ok(not has_column_privilege('authenticated', 'public.store_payments', 'metadata', 'SELECT'),
  'authenticated cannot read payment metadata');
select ok(not has_column_privilege('authenticated', 'public.store_payments', 'last_error', 'SELECT'),
  'authenticated cannot read payment last_error');
select ok(not has_column_privilege('authenticated', 'public.store_payments', 'chargily_checkout_id', 'SELECT'),
  'authenticated cannot read chargily_checkout_id');
select ok(not has_table_privilege('authenticated', 'public.store_payments', 'INSERT'),
  'authenticated cannot insert payments');
select ok(not has_table_privilege('authenticated', 'public.store_payments', 'UPDATE'),
  'authenticated cannot update payments');
select ok(not has_table_privilege('authenticated', 'public.store_payments', 'DELETE'),
  'authenticated cannot delete payments');
select ok(not has_table_privilege('anon', 'public.store_payments', 'SELECT'),
  'anon cannot read payments');
select ok(not has_table_privilege('anon', 'public.store_payments', 'INSERT'),
  'anon cannot insert payments');
select ok(not has_table_privilege('authenticated', 'public.billing_anomalies', 'SELECT'),
  'authenticated cannot read billing anomalies');
select ok(not has_table_privilege('anon', 'public.billing_anomalies', 'SELECT'),
  'anon cannot read billing anomalies');
select ok(has_table_privilege('service_role', 'public.store_payments', 'INSERT'),
  'service_role can insert payments');
select ok(has_table_privilege('service_role', 'public.billing_anomalies', 'SELECT'),
  'service_role can read anomalies');

-- Key constraints/indexes
select col_not_null('public', 'store_payments', 'chargily_amount_unit', 'chargily_amount_unit is required');
select ok(exists (
  select 1 from pg_constraint c join pg_class t on t.oid=c.conrelid
  join pg_namespace n on n.oid=t.relnamespace
  where n.nspname='public' and t.relname='store_payments' and c.conname='store_payments_amount_dzd_check'
), 'amount/plan check exists');
select ok(exists (
  select 1 from pg_indexes where schemaname='public' and tablename='store_payments'
  and indexname='store_payments_one_blocking_per_store_idx'
), 'one-blocking-payment partial unique index exists');
select ok(exists (
  select 1 from pg_constraint c join pg_class t on t.oid=c.conrelid
  join pg_namespace n on n.oid=t.relnamespace
  where n.nspname='public' and t.relname='store_payments' and c.conname='store_payments_chargily_checkout_id_key'
), 'chargily_checkout_id unique constraint exists');

-- SECURITY DEFINER function hardening
select ok((
  select prosecdef and proconfig = array['search_path=""']
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='begin_store_checkout'
), 'begin_store_checkout is SECURITY DEFINER with pinned search_path');
select ok((
  select prosecdef and proconfig = array['search_path=""']
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='activate_store_subscription'
), 'activate_store_subscription is SECURITY DEFINER with pinned search_path');
select ok(not has_function_privilege('authenticated', 'public.begin_store_checkout(uuid, store_plan, integer, text, boolean, jsonb, boolean, uuid, timestamp with time zone)', 'EXECUTE'),
  'authenticated cannot execute begin_store_checkout');
select ok(not has_function_privilege('anon', 'public.activate_store_subscription(uuid, text, integer, text, boolean, billing_payment_status, text, integer, integer, boolean)', 'EXECUTE'),
  'anon cannot execute activate_store_subscription');
select ok(not has_function_privilege('public', 'public.record_billing_anomaly(text, text, uuid, uuid, text, text, jsonb)', 'EXECUTE'),
  'public cannot execute record_billing_anomaly');

-- Fixtures
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'seller-a@example.com'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'seller-b@example.com');

insert into public.stores (id, slug, name, owner_user_id, plan, status)
values
  ('11111111-1111-1111-1111-111111111111', 'bill-a', 'Bill A', 'aaaaaaaa-0000-0000-0000-000000000001', 'free', 'active'),
  ('22222222-2222-2222-2222-222222222222', 'bill-b', 'Bill B', 'bbbbbbbb-0000-0000-0000-000000000002', 'starter', 'active');

update public.stores
set plan_started_at = '2026-01-01T00:00:00Z'::timestamptz,
    plan_expires_at = '2026-02-01T00:00:00Z'::timestamptz
where id = '22222222-2222-2222-2222-222222222222';

-- Invalid plan/amount/unit rejected
select throws_like($q$
  insert into public.store_payments (store_id, plan, amount_dzd, currency, chargily_amount, chargily_amount_unit, chargily_livemode, status)
  values ('11111111-1111-1111-1111-111111111111', 'starter', 1900, 'dzd', 1900, 'whole_dzd', false, 'pending')
$q$, '%store_payments_amount_dzd_check%', 'mismatched plan/amount is rejected');
select throws_like($q$
  insert into public.store_payments (store_id, plan, amount_dzd, currency, chargily_amount, chargily_amount_unit, chargily_livemode, status)
  values ('11111111-1111-1111-1111-111111111111', 'starter', 1000, 'dzd', 1000, 'dinars', false, 'pending')
$q$, '%store_payments_chargily_amount_unit_check%', 'unknown amount unit is rejected');

-- begin_store_checkout: happy path and same-args idempotency
select lives_ok($q$
  select public.begin_store_checkout('11111111-1111-1111-1111-111111111111'::uuid,'starter'::public.store_plan,1000,'whole_dzd',false,'{"source":"test"}'::jsonb,false,'aaaaaaaa-0000-0000-0000-000000000001'::uuid,'2026-03-01T00:00:00Z'::timestamptz)
$q$, 'begin_store_checkout creates a starter intent');
select is((select count(*)::bigint from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'), 1::bigint, 'one payment row created');
select is((select status::text from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'), 'creating', 'new intent starts as creating');
select lives_ok($q$
  select public.begin_store_checkout('11111111-1111-1111-1111-111111111111'::uuid,'starter'::public.store_plan,1000,'whole_dzd',false,'{"source":"test"}'::jsonb,false,'aaaaaaaa-0000-0000-0000-000000000001'::uuid,'2026-03-01T00:01:00Z'::timestamptz)
$q$, 'same open intent returns existing row (idempotent)');
select is((select count(*)::bigint from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'), 1::bigint, 'idempotent begin did not create duplicate row');

-- Conflicting open intent / concurrency guards
select throws_like($q$
  select public.begin_store_checkout('11111111-1111-1111-1111-111111111111'::uuid,'pro'::public.store_plan,1900,'whole_dzd',false,'{}'::jsonb,false,'aaaaaaaa-0000-0000-0000-000000000001'::uuid,'2026-03-01T00:02:00Z'::timestamptz)
$q$, '%BILLING_OPEN_PAYMENT%', 'conflicting open intent is rejected');
select throws_like($q$
  insert into public.store_payments (store_id, plan, amount_dzd, currency, chargily_amount, chargily_amount_unit, chargily_livemode, status)
  values ('11111111-1111-1111-1111-111111111111', 'pro', 1900, 'dzd', 1900, 'whole_dzd', false, 'pending')
$q$, '%store_payments_one_blocking_per_store_idx%', 'partial unique index blocks second blocking payment');

-- Owner mismatch rejected
select throws_like($q$
  select public.begin_store_checkout('11111111-1111-1111-1111-111111111111'::uuid,'starter'::public.store_plan,1000,'whole_dzd',false,'{}'::jsonb,false,'bbbbbbbb-0000-0000-0000-000000000002'::uuid,'2026-03-01T00:02:00Z'::timestamptz)
$q$, '%BILLING_OWNER_MISMATCH%', 'initiator must own the store');

-- Attach verified checkout
select lives_ok($q$
  select public.attach_store_checkout((select id from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'),'checkout_aaa_1','https://pay.chargily.net/test/checkouts/checkout_aaa_1',1000,'whole_dzd',false,'pending'::public.billing_payment_status,null,null,null)
$q$, 'attach_store_checkout accepts verified matching checkout');
select is((select status::text from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'), 'pending', 'attached checkout moves to pending');

-- Duplicate checkout id rejected
insert into public.store_payments (store_id, plan, amount_dzd, currency, chargily_amount, chargily_amount_unit, chargily_livemode, status, fulfillment_status, metadata)
values ('22222222-2222-2222-2222-222222222222', 'starter', 1000, 'dzd', 1000, 'whole_dzd', false, 'creating', 'none', '{}'::jsonb);
select throws_like($q$
  select public.attach_store_checkout((select id from public.store_payments where store_id='22222222-2222-2222-2222-222222222222' and status='creating' limit 1),'checkout_aaa_1','https://pay.chargily.net/test/checkouts/checkout_aaa_1',1000,'whole_dzd',false,'pending'::public.billing_payment_status,null,null,null)
$q$, '%BILLING_DUPLICATE_CHECKOUT%', 'duplicate checkout id is rejected');

-- Amount mismatch cannot be attached
select throws_like($q$
  select public.attach_store_checkout((select id from public.store_payments where store_id='22222222-2222-2222-2222-222222222222' and status='creating' limit 1),'checkout_bbb_2','https://pay.chargily.net/test/checkouts/checkout_bbb_2',1900,'whole_dzd',false,'pending'::public.billing_payment_status,null,null,null)
$q$, '%BILLING_VERIFICATION_MISMATCH%', 'amount/unit mismatch cannot attach checkout');

-- Reconciliation / creation-failure semantics
select lives_ok($q$
  select public.apply_store_payment_state((select id from public.store_payments where store_id='22222222-2222-2222-2222-222222222222' and status='creating' limit 1),'reconciliation_required'::public.billing_payment_status,null,'create_timeout','timeout',true)
$q$, 'uncertain creation becomes reconciliation_required');
select is((select status::text from public.store_payments where store_id='22222222-2222-2222-2222-222222222222' and chargily_checkout_id is null), 'reconciliation_required', 'reconciliation_required retained');
select throws_like($q$
  select public.begin_store_checkout('22222222-2222-2222-2222-222222222222'::uuid,'pro'::public.store_plan,1900,'whole_dzd',false,'{}'::jsonb,true,'bbbbbbbb-0000-0000-0000-000000000002'::uuid,'2026-01-15T00:00:00Z'::timestamptz)
$q$, '%BILLING_OPEN_PAYMENT%', 'reconciliation_required still blocks new checkout');
select lives_ok($q$
  select public.apply_store_payment_state((select id from public.store_payments where store_id='22222222-2222-2222-2222-222222222222' and status='reconciliation_required' limit 1),'creation_failed'::public.billing_payment_status,null,'create_failed','provider rejected',false)
$q$, 'definite creation failure recorded');
select lives_ok($q$
  select public.begin_store_checkout('22222222-2222-2222-2222-222222222222'::uuid,'pro'::public.store_plan,1900,'whole_dzd',false,'{}'::jsonb,true,'bbbbbbbb-0000-0000-0000-000000000002'::uuid,'2026-01-15T00:00:00Z'::timestamptz)
$q$, 'creation_failed releases blocking constraint for a new intent');
select lives_ok($q$
  select public.apply_store_payment_state((select id from public.store_payments where store_id='22222222-2222-2222-2222-222222222222' and status='creating' limit 1),'creation_failed'::public.billing_payment_status,null,'cleanup','test cleanup',false)
$q$, 'cleanup creation_failed releases block for rule D test');
select throws_like($q$
  select public.apply_store_payment_state((select id from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'),'creation_failed'::public.billing_payment_status,null,'x','x',false)
$q$, '%BILLING_STATE_CONFLICT%', 'cannot creation_fail an attached checkout');

-- Activate subscription (authoritative paid only)
select lives_ok($q$
  select public.activate_store_subscription((select id from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'),'checkout_aaa_1',1000,'whole_dzd',false,'paid'::public.billing_payment_status,'EDAHABIA',null,null,false)
$q$, 'verified paid checkout activates subscription');
select is((select plan::text from public.stores where id='11111111-1111-1111-1111-111111111111'), 'starter', 'store plan upgraded to starter');
select ok((select plan_started_at = '2026-03-01T00:00:00Z'::timestamptz and plan_expires_at = '2026-04-01T00:00:00Z'::timestamptz from public.stores where id='11111111-1111-1111-1111-111111111111'), 'fresh purchase gets 1 month from now');
select is((select fulfillment_status::text from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'), 'applied', 'payment marked applied');
select lives_ok($q$
  select public.activate_store_subscription((select id from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'),'checkout_aaa_1',1000,'whole_dzd',false,'paid'::public.billing_payment_status,'EDAHABIA',null,null,false)
$q$, 'repeated activation is idempotent');
select ok((select plan_expires_at = '2026-04-01T00:00:00Z'::timestamptz from public.stores where id='11111111-1111-1111-1111-111111111111'), 'idempotent activation does not extend expiry');

-- Unverified/mismatched payment cannot activate (held for review)
insert into public.stores (id, slug, name, owner_user_id, plan, status)
values ('33333333-3333-3333-3333-333333333333', 'bill-c', 'Bill C', 'aaaaaaaa-0000-0000-0000-000000000001', 'free', 'active');
insert into public.store_payments (id, store_id, plan, amount_dzd, currency, chargily_amount, chargily_amount_unit, chargily_livemode, chargily_checkout_id, chargily_checkout_url, status, fulfillment_status, metadata)
values ('33333333-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'starter', 1000, 'dzd', 1000, 'whole_dzd', false, 'checkout_ccc_1', 'https://pay.chargily.net/test/checkouts/checkout_ccc_1', 'pending', 'none', '{}'::jsonb);
select lives_ok($q$
  select public.activate_store_subscription('33333333-0000-0000-0000-000000000001'::uuid,'checkout_ccc_1',999,'whole_dzd',false,'paid'::public.billing_payment_status,'EDAHABIA',null,null,false)
$q$, 'mismatched activation does not throw (held for review)');
select is((select plan::text from public.stores where id='33333333-3333-3333-3333-333333333333'), 'free', 'mismatched payment did not activate plan');
select is((select fulfillment_status::text from public.store_payments where id='33333333-0000-0000-0000-000000000001'), 'held_for_review', 'mismatched payment held for review');
select ok((select count(*) > 0 from public.billing_anomalies where payment_id='33333333-0000-0000-0000-000000000001'), 'anomaly recorded for mismatch');

-- Rule D: same-plan renewal extends from expiry (store bill-b expires 2026-02-01)
insert into public.store_payments (id, store_id, plan, amount_dzd, currency, chargily_amount, chargily_amount_unit, chargily_livemode, chargily_checkout_id, chargily_checkout_url, status, fulfillment_status, metadata, period_start, period_end)
values ('22222222-0000-0000-0000-000000000099', '22222222-2222-2222-2222-222222222222', 'starter', 1000, 'dzd', 1000, 'whole_dzd', false, 'checkout_bbb_renew', 'https://pay.chargily.net/test/checkouts/checkout_bbb_renew', 'pending', 'none', '{}'::jsonb, '2026-02-01T00:00:00Z', '2026-03-01T00:00:00Z');
select lives_ok($q$
  select public.activate_store_subscription('22222222-0000-0000-0000-000000000099'::uuid,'checkout_bbb_renew',1000,'whole_dzd',false,'paid'::public.billing_payment_status,'CIB',null,null,false)
$q$, 'same-plan renewal activates');
select ok((select plan_started_at='2026-02-01T00:00:00Z'::timestamptz and plan_expires_at='2026-03-01T00:00:00Z'::timestamptz from public.stores where id='22222222-2222-2222-2222-222222222222'), 'renewal extends from existing expiry');

-- Rule D: Starter -> Pro requires no_credit_ack
select throws_like($q$
  select public.begin_store_checkout('22222222-2222-2222-2222-222222222222'::uuid,'pro'::public.store_plan,1900,'whole_dzd',false,'{}'::jsonb,false,'bbbbbbbb-0000-0000-0000-000000000002'::uuid,'2026-02-15T00:00:00Z'::timestamptz)
$q$, '%BILLING_ACK_REQUIRED%', 'starter->pro requires no-credit ack');
select lives_ok($q$
  select public.begin_store_checkout('22222222-2222-2222-2222-222222222222'::uuid,'pro'::public.store_plan,1900,'whole_dzd',false,'{}'::jsonb,true,'bbbbbbbb-0000-0000-0000-000000000002'::uuid,'2026-02-15T00:00:00Z'::timestamptz)
$q$, 'starter->pro allowed with ack');

-- Rule D: Pro -> Starter blocked until expiry
insert into public.stores (id, slug, name, owner_user_id, plan, status, plan_started_at, plan_expires_at)
values ('44444444-4444-4444-4444-444444444444', 'bill-d', 'Bill D', 'aaaaaaaa-0000-0000-0000-000000000001', 'pro', 'active', '2026-03-01T00:00:00Z', '2026-04-01T00:00:00Z');
select throws_like($q$
  select public.begin_store_checkout('44444444-4444-4444-4444-444444444444'::uuid,'starter'::public.store_plan,1000,'whole_dzd',false,'{}'::jsonb,false,'aaaaaaaa-0000-0000-0000-000000000001'::uuid,'2026-03-15T00:00:00Z'::timestamptz)
$q$, '%BILLING_DOWNGRADE_BLOCKED%', 'pro->starter blocked before expiry');
select lives_ok($q$
  select public.begin_store_checkout('44444444-4444-4444-4444-444444444444'::uuid,'starter'::public.store_plan,1000,'whole_dzd',false,'{}'::jsonb,false,'aaaaaaaa-0000-0000-0000-000000000001'::uuid,'2026-04-02T00:00:00Z'::timestamptz)
$q$, 'after pro expiry, starter is allowed as fresh purchase');

-- RLS: seller reads only own payment rows (safe columns only)
set local role authenticated;
set local "request.jwt.claim.sub" = 'aaaaaaaa-0000-0000-0000-000000000001';
select is((select count(*)::bigint from public.store_payments where store_id='11111111-1111-1111-1111-111111111111'), 1::bigint, 'seller A can read own store payment history');
select is((select count(*)::bigint from public.store_payments where store_id='22222222-2222-2222-2222-222222222222'), 0::bigint, 'seller A cannot read other store payment history');
select is((select count(*)::bigint from public.store_payments), 3::bigint, 'seller A sees only own rows total');
reset role;

-- RLS: anon cannot read payments
set local role anon;
select throws_ok($q$ select count(*)::bigint from public.store_payments $q$, '42501', null, 'anon cannot select payments (privilege denied)');
reset role;

-- Existing Phase 1 seller settings permission still works
set local role authenticated;
set local "request.jwt.claim.sub" = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.stores set name = 'Bill A Updated' where id='11111111-1111-1111-1111-111111111111';
select is((select name from public.stores where id='11111111-1111-1111-1111-111111111111'), 'Bill A Updated', 'phase 1 seller settings update still works');
reset role;

select * from finish();
rollback;

