-- Regression tests for 0024_store_seller_update_hardening.sql.
--
-- Verifies that seller JWTs (authenticated role) can update only their own
-- storefront settings columns, while plan, limits, status, ownership, slug and
-- other privileged columns remain service-role only.
--
-- Run locally with: supabase test db

begin;

select plan(50);

-- RLS policy shape and role/command restrictions.
select policies_are(
  'public',
  'stores',
  array['Public reads active stores', 'Owner updates allowed settings'],
  'stores has only the intended RLS policies'
);
select policy_cmd_is('public', 'stores', 'Owner updates allowed settings', 'UPDATE',
  'seller store policy applies to UPDATE only');
select policy_roles_are('public', 'stores', 'Owner updates allowed settings',
  array['authenticated'], 'seller store policy applies to authenticated only');

-- Table-level privileges.
select ok(has_table_privilege('authenticated', 'public.stores', 'SELECT'),
  'authenticated can select stores');
select ok(has_table_privilege('anon', 'public.stores', 'SELECT'),
  'anon can select stores');
select ok(not has_table_privilege('authenticated', 'public.stores', 'INSERT'),
  'authenticated cannot insert stores');
select ok(not has_table_privilege('authenticated', 'public.stores', 'DELETE'),
  'authenticated cannot delete stores');
select ok(not has_table_privilege('authenticated', 'public.stores', 'TRUNCATE'),
  'authenticated cannot truncate stores');
select ok(not has_table_privilege('anon', 'public.stores', 'UPDATE'),
  'anon cannot update stores');
select ok(not has_table_privilege('anon', 'public.stores', 'INSERT'),
  'anon cannot insert stores');
select ok(not has_table_privilege('anon', 'public.stores', 'DELETE'),
  'anon cannot delete stores');
select ok(has_table_privilege('service_role', 'public.stores', 'INSERT'),
  'service_role can insert stores');
select ok(has_table_privilege('service_role', 'public.stores', 'UPDATE'),
  'service_role can update stores');
select ok(has_table_privilege('service_role', 'public.stores', 'DELETE'),
  'service_role can delete stores');

-- The exact nine seller-editable columns.
select ok(has_column_privilege('authenticated', 'public.stores', 'name', 'UPDATE'),
  'seller can update name');
select ok(has_column_privilege('authenticated', 'public.stores', 'theme_primary_color', 'UPDATE'),
  'seller can update theme_primary_color');
select ok(has_column_privilege('authenticated', 'public.stores', 'theme_secondary_color', 'UPDATE'),
  'seller can update theme_secondary_color');
select ok(has_column_privilege('authenticated', 'public.stores', 'theme_accent_color', 'UPDATE'),
  'seller can update theme_accent_color');
select ok(has_column_privilege('authenticated', 'public.stores', 'accent_color', 'UPDATE'),
  'seller can update accent_color');
select ok(has_column_privilege('authenticated', 'public.stores', 'mascot_enabled', 'UPDATE'),
  'seller can update mascot_enabled');
select ok(has_column_privilege('authenticated', 'public.stores', 'mascot_pack', 'UPDATE'),
  'seller can update mascot_pack');
select ok(has_column_privilege('authenticated', 'public.stores', 'font_family', 'UPDATE'),
  'seller can update font_family');
select ok(has_column_privilege('authenticated', 'public.stores', 'font_scope', 'UPDATE'),
  'seller can update font_scope');

-- Privileged columns must not be writable by authenticated role.
select ok(not has_column_privilege('authenticated', 'public.stores', 'plan', 'UPDATE'),
  'seller cannot update plan column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'status', 'UPDATE'),
  'seller cannot update status column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'max_products', 'UPDATE'),
  'seller cannot update max_products column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'max_orders_per_month', 'UPDATE'),
  'seller cannot update max_orders_per_month column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'max_images', 'UPDATE'),
  'seller cannot update max_images column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'max_categories', 'UPDATE'),
  'seller cannot update max_categories column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'customer_emails_enabled', 'UPDATE'),
  'seller cannot update customer_emails_enabled column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'remove_branding', 'UPDATE'),
  'seller cannot update remove_branding column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'owner_user_id', 'UPDATE'),
  'seller cannot update owner_user_id column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'slug', 'UPDATE'),
  'seller cannot update slug column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'created_at', 'UPDATE'),
  'seller cannot update created_at column');
select ok(not has_column_privilege('authenticated', 'public.stores', 'updated_at', 'UPDATE'),
  'seller cannot update updated_at column');

-- Set up two stores with distinct owners and backdated updated_at so the
-- trigger can be observed.
insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'owner-one@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'owner-two@example.com');

insert into public.stores (
  id, slug, name, owner_user_id, plan, status,
  max_products, max_orders_per_month, max_images, max_categories,
  customer_emails_enabled, remove_branding,
  theme_primary_color, theme_secondary_color, theme_accent_color, accent_color,
  mascot_enabled, mascot_pack, font_family, font_scope, updated_at
)
values
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'perm-test-one', 'Original One',
    '11111111-1111-1111-1111-111111111111', 'starter', 'active',
    30, 100, 50, 10, false, false,
    '#0f5e83', '#d8e7f0', '#e6a85c', '#0f5e83',
    true, 'flexy', 'default', 'all', now() - interval '1 hour'
  ),
  (
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'perm-test-two', 'Original Two',
    '22222222-2222-2222-2222-222222222222', 'free', 'active',
    10, 30, 20, 5, false, false,
    '#0f5e83', '#d8e7f0', '#e6a85c', '#0f5e83',
    true, 'flexy', 'default', 'all', now() - interval '1 hour'
  );

-- Behaviour as the owner of store one.
set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';

update public.stores
set name = 'Updated One',
    theme_primary_color = '#123456',
    theme_secondary_color = '#abcdef',
    theme_accent_color = '#654321',
    accent_color = '#123456',
    mascot_enabled = false,
    mascot_pack = 'fennec',
    font_family = 'classic',
    font_scope = 'titles'
where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

select is(
  (select count(*) from public.stores where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    and name = 'Updated One'
    and theme_primary_color = '#123456'
    and theme_secondary_color = '#abcdef'
    and theme_accent_color = '#654321'
    and accent_color = '#123456'
    and mascot_enabled = false
    and mascot_pack = 'fennec'
    and font_family = 'classic'
    and font_scope = 'titles'),
  1::bigint,
  'seller can update all nine allowed settings columns in one statement'
);

select ok(
  (select updated_at > now() - interval '10 minutes' from public.stores
   where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  'stores_set_updated_at trigger still fires on allowed settings update'
);

select throws_ok($q$
  update public.stores set plan = 'pro' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$q$, '42501', null, 'seller cannot change plan');

select throws_ok($q$
  update public.stores set status = 'suspended' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$q$, '42501', null, 'seller cannot change status');

select throws_ok($q$
  update public.stores
  set max_products = 100, max_orders_per_month = 1000,
      max_images = 100, max_categories = 20
  where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$q$, '42501', null, 'seller cannot change plan limits');

select throws_ok($q$
  update public.stores
  set owner_user_id = '22222222-2222-2222-2222-222222222222'
  where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$q$, '42501', null, 'seller cannot transfer store ownership');

select throws_ok($q$
  update public.stores set slug = 'hijacked-slug'
  where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$q$, '42501', null, 'seller cannot change store slug');

select throws_ok($q$
  update public.stores set customer_emails_enabled = true, remove_branding = true
  where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$q$, '42501', null, 'seller cannot enable privileged store flags');

select throws_ok($q$
  update public.stores set name = 'Partial Hijack', plan = 'pro'
  where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$q$, '42501', null, 'mixed allowed and privileged payload is rejected');

select is(
  (select name from public.stores where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  'Updated One',
  'mixed rejection leaves allowed column unchanged (atomic)'
);

select throws_ok($q$
  insert into public.stores (slug, name) values ('seller-inserted', 'Nope')
$q$, '42501', null, 'seller cannot insert a store');

select throws_ok($q$
  delete from public.stores where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$q$, '42501', null, 'seller cannot delete a store');

-- Cross-store RLS check: store two belongs to another seller.
update public.stores
set name = 'Hijacked Two'
where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

select is(
  (select name from public.stores where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  'Original Two',
  'seller cannot update another store even for an allowed column'
);

-- Anonymous role cannot mutate stores.
set local role anon;
select throws_ok($q$
  update public.stores set name = 'Anon Name'
  where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$q$, '42501', null, 'anon cannot update stores');

-- service_role retains full administrative control for platform APIs.
set local role service_role;
update public.stores
set plan = 'pro', max_products = 60, status = 'active'
where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

select is(
  (select plan || ':' || max_products from public.stores
   where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  'pro:60',
  'service_role can still update plan and limits'
);

select * from finish();
rollback;
