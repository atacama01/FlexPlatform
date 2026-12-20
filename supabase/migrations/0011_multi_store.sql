-- Multi-store platform: tenants, store-scoped catalog/orders, plans and limits.
-- The existing Flex Store is backfilled as the first store ("flex-store").

do $$
begin
  if not exists (select 1 from pg_type where typname = 'store_plan') then
    create type public.store_plan as enum ('free', 'starter', 'pro');
  end if;
  if not exists (select 1 from pg_type where typname = 'store_status') then
    create type public.store_status as enum ('active', 'suspended');
  end if;
end;
$$;

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  owner_user_id uuid references auth.users (id) on delete set null,
  plan public.store_plan not null default 'free',
  status public.store_status not null default 'active',
  max_products integer not null default 10,
  max_orders_per_month integer not null default 30,
  max_images integer not null default 20,
  max_categories integer not null default 5,
  customer_emails_enabled boolean not null default false,
  accent_color text not null default '#0f5e83',
  remove_branding boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stores_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint stores_name_length check (char_length(btrim(name)) between 1 and 120),
  constraint stores_limits_range check (
    max_products between 1 and 1000
    and max_orders_per_month between 1 and 10000
    and max_images between 1 and 1000
    and max_categories between 1 and 200
  )
);

-- Single global control row. The app checks this before every order so a
-- super admin can pause all selling without touching individual stores.
create table if not exists public.platform_state (
  id boolean primary key default true check (id),
  paused boolean not null default false,
  paused_message text not null default 'The platform is temporarily paused. Please try again soon.',
  updated_at timestamptz not null default now()
);

insert into public.platform_state (id) values (true) on conflict (id) do nothing;

alter table public.platform_state enable row level security;
create policy "Public reads platform state" on public.platform_state for select to anon, authenticated
  using (true);
grant select on public.platform_state to anon, authenticated;
grant all on public.platform_state to service_role;

create or replace function public.get_platform_state()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'paused', s.paused,
    'message', s.paused_message
  ) from public.platform_state s where s.id = true;
$$;
revoke all on function public.get_platform_state() from public;
grant execute on function public.get_platform_state() to anon, authenticated, service_role;

create or replace function public.set_platform_paused(p_paused boolean, p_message text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_message text;
begin
  if not public.is_super_admin() then
    raise exception 'Not authorised.' using errcode = '42501';
  end if;
  v_message := case
    when p_paused then coalesce(nullif(btrim(coalesce(p_message, '')), ''),
      'The platform is temporarily paused. Please try again soon.')
    else 'The platform is temporarily paused. Please try again soon.'
  end;
  update public.platform_state
  set paused = p_paused, paused_message = v_message, updated_at = now()
  where id = true;
  return public.get_platform_state();
end;
$$;
revoke all on function public.set_platform_paused(boolean, text) from public;
grant execute on function public.set_platform_paused(boolean, text) to authenticated;

-- Profile roles. is_seller is kept for compatibility with older code.
alter table public.profiles
  add column if not exists role text not null default 'seller',
  add column if not exists store_id uuid references public.stores (id) on delete set null;

alter table public.profiles
  drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('super_admin', 'seller', 'buyer'));

-- Backfill the first store before adding tenant columns elsewhere.
insert into public.stores (
  slug, name, owner_user_id, plan, status,
  max_products, max_orders_per_month, max_images, max_categories
)
values ('flex-store', 'Flex Store', null, 'pro', 'active', 60, 400, 120, 30)
on conflict (slug) do nothing;

update public.profiles p
set role = 'super_admin',
    store_id = (select id from public.stores where slug = 'flex-store')
where p.is_seller = true and p.role = 'seller';

-- Add store_id to every tenant-owned table and backfill existing rows.
alter table public.categories add column if not exists store_id uuid;
alter table public.products add column if not exists store_id uuid;
alter table public.shipping_rates add column if not exists store_id uuid;
alter table public.payment_methods add column if not exists store_id uuid;
alter table public.orders add column if not exists store_id uuid;
alter table public.order_items add column if not exists store_id uuid;

update public.categories set store_id = (select id from public.stores where slug = 'flex-store') where store_id is null;
update public.products set store_id = (select id from public.stores where slug = 'flex-store') where store_id is null;
update public.shipping_rates set store_id = (select id from public.stores where slug = 'flex-store') where store_id is null;
update public.payment_methods set store_id = (select id from public.stores where slug = 'flex-store') where store_id is null;
update public.orders set store_id = (select id from public.stores where slug = 'flex-store') where store_id is null;
update public.order_items set store_id = (select id from public.stores where slug = 'flex-store') where store_id is null;

-- Tenant inserts supply store_id explicitly (store-aware queries and RPCs).

-- Store settings become per-store. Change the singleton id to a UUID.
alter table public.store_settings drop constraint if exists store_settings_singleton;
alter table public.store_settings alter column id drop default;
alter table public.store_settings alter column id type uuid using extensions.gen_random_uuid();
alter table public.store_settings add column if not exists store_id uuid;
update public.store_settings set store_id = (select id from public.stores where slug = 'flex-store') where store_id is null;
alter table public.store_settings alter column id set default extensions.gen_random_uuid();
alter table public.store_settings alter column store_id set not null;
alter table public.store_settings add constraint store_settings_store_id_key unique (store_id);

-- Shipping fees are per store. Drop the old global FK from orders first.
alter table public.orders drop constraint if exists orders_wilaya_code_fkey;
alter table public.shipping_rates drop constraint if exists shipping_rates_pkey;
alter table public.shipping_rates add primary key (store_id, wilaya_code);
alter table public.shipping_rates drop constraint if exists shipping_rates_wilaya_name_key;
alter table public.shipping_rates add constraint shipping_rates_store_wilaya_name_key unique (store_id, wilaya_name);
alter table public.shipping_rates alter column store_id set not null;

alter table public.categories drop constraint if exists categories_name_key;
alter table public.categories drop constraint if exists categories_slug_key;
alter table public.categories add constraint categories_store_name_key unique (store_id, name);
alter table public.categories add constraint categories_store_slug_key unique (store_id, slug);

alter table public.categories alter column store_id set not null;
alter table public.products alter column store_id set not null;
alter table public.payment_methods alter column store_id set not null;
alter table public.orders alter column store_id set not null;
alter table public.order_items alter column store_id set not null;

alter table public.stores add constraint stores_owner_fk foreign key (owner_user_id) references auth.users (id) on delete set null;
alter table public.store_settings add constraint store_settings_store_fk foreign key (store_id) references public.stores (id) on delete cascade;
alter table public.categories add constraint categories_store_fk foreign key (store_id) references public.stores (id) on delete cascade;
alter table public.products add constraint products_store_fk foreign key (store_id) references public.stores (id) on delete cascade;
alter table public.shipping_rates add constraint shipping_rates_store_fk foreign key (store_id) references public.stores (id) on delete cascade;
alter table public.payment_methods add constraint payment_methods_store_fk foreign key (store_id) references public.stores (id) on delete cascade;
alter table public.orders add constraint orders_store_fk foreign key (store_id) references public.stores (id) on delete cascade;
alter table public.order_items add constraint order_items_store_fk foreign key (store_id) references public.stores (id) on delete cascade;
alter table public.profiles add constraint profiles_store_fk foreign key (store_id) references public.stores (id) on delete set null;

create index if not exists products_store_active_idx on public.products (store_id, is_active, created_at desc);
create index if not exists categories_store_name_idx on public.categories (store_id, name);
create index if not exists orders_store_created_idx on public.orders (store_id, created_at desc);
create index if not exists orders_store_status_idx on public.orders (store_id, status, created_at desc);
create index if not exists payment_methods_store_enabled_idx on public.payment_methods (store_id, is_enabled);

create trigger stores_set_updated_at before update on public.stores for each row execute function public.set_updated_at();

-- Create the per-store settings and 58 blank shipping rows whenever a store is added.
create or replace function public.create_store_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.store_settings (store_id, store_name, store_description, is_open, closed_message)
  values (
    new.id,
    new.name,
    'A small store powered by Flex Store.',
    true,
    'Our store is temporarily closed. Please check back soon.'
  )
  on conflict (store_id) do nothing;

  if exists (select 1 from public.stores where slug = 'flex-store' and id <> new.id) then
    insert into public.shipping_rates (store_id, wilaya_code, wilaya_name, home_fee_dzd, pickup_fee_dzd)
    select new.id, wilaya_code, wilaya_name, null, null
    from public.shipping_rates
    where store_id = (select id from public.stores where slug = 'flex-store')
    on conflict (store_id, wilaya_code) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists stores_create_defaults on public.stores;
create trigger stores_create_defaults after insert on public.stores for each row execute function public.create_store_defaults();

-- Free-plan enforcement triggers. Server-side, not just UI.
create or replace function public.enforce_product_limit()
returns trigger
language plpgsql
as $$
declare
  v_store public.stores%rowtype;
  v_count integer;
  v_images integer;
  v_new_images integer;
begin
  select * into v_store from public.stores where id = new.store_id;
  if not found then return new; end if;

  if new.is_active then
    select count(*) into v_count from public.products
    where store_id = new.store_id and is_active = true
      and (tg_op <> 'UPDATE' or id <> new.id);
    if v_count >= v_store.max_products then
      raise exception 'PRODUCT_LIMIT_REACHED: this plan allows % active products.', v_store.max_products
        using errcode = '22023';
    end if;
  end if;

  -- The legacy image_url mirrors image_urls[1], so count distinct URLs only.
  select count(*) into v_images from (
    select distinct url from (
      select unnest(coalesce(image_urls, '{}'::text[])) as url from public.products
      where store_id = new.store_id and (tg_op <> 'UPDATE' or id <> new.id)
      union all
      select image_url from public.products
      where store_id = new.store_id and image_url is not null and (tg_op <> 'UPDATE' or id <> new.id)
      union all
      select landing_image_url from public.products
      where store_id = new.store_id and landing_image_url is not null and (tg_op <> 'UPDATE' or id <> new.id)
    ) all_urls where url is not null and url <> ''
  ) distinct_urls;

  select count(*) into v_new_images from (
    select distinct url from (
      select unnest(coalesce(new.image_urls, '{}'::text[])) as url
      union all select new.image_url
      union all select new.landing_image_url
    ) incoming where url is not null and url <> ''
  ) distinct_incoming;

  if v_images + v_new_images > v_store.max_images then
    raise exception 'IMAGE_LIMIT_REACHED: this plan allows % images.', v_store.max_images
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists products_enforce_limits on public.products;
create trigger products_enforce_limits before insert or update of is_active, image_url, image_urls, landing_image_url, store_id
  on public.products for each row execute function public.enforce_product_limit();

create or replace function public.enforce_category_limit()
returns trigger
language plpgsql
as $$
declare
  v_store public.stores%rowtype;
  v_count integer;
begin
  select * into v_store from public.stores where id = new.store_id;
  if not found then return new; end if;
  select count(*) into v_count from public.categories
  where store_id = new.store_id and (tg_op <> 'UPDATE' or id <> new.id);
  if v_count >= v_store.max_categories then
    raise exception 'CATEGORY_LIMIT_REACHED: this plan allows % categories.', v_store.max_categories
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists categories_enforce_limit on public.categories;
create trigger categories_enforce_limit before insert on public.categories
  for each row execute function public.enforce_category_limit();

-- Store-aware auth helpers.
create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'super_admin'
  );
$$;

create or replace function public.owns_store(p_store_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_super_admin() or exists (
    select 1 from public.stores s
    where s.id = p_store_id and s.owner_user_id = auth.uid()
  );
$$;

create or replace function public.is_seller()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('seller', 'super_admin')
  );
$$;

revoke all on function public.is_super_admin() from public;
revoke all on function public.owns_store(uuid) from public;
grant execute on function public.is_super_admin() to authenticated, anon;
grant execute on function public.owns_store(uuid) to authenticated, anon;

-- Replace single-tenant RLS policies.
do $$
declare
  r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end;
$$;

alter table public.platform_state enable row level security;
create policy "Public reads platform state" on public.platform_state for select to anon, authenticated
  using (true);

alter table public.stores enable row level security;
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.shipping_rates enable row level security;
alter table public.store_settings enable row level security;
alter table public.payment_methods enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "Public reads active stores" on public.stores for select to anon, authenticated
  using (status = 'active' or public.is_super_admin() or owner_user_id = auth.uid());
create policy "Owner manages store" on public.stores for all to authenticated
  using (public.owns_store(id)) with check (public.owns_store(id));

create policy "Profile self or admin" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_super_admin());
create policy "Admin manages profiles" on public.profiles for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy "Public reads store categories" on public.categories for select to anon, authenticated
  using (exists (select 1 from public.stores s where s.id = store_id and s.status = 'active'));
create policy "Owner manages categories" on public.categories for all to authenticated
  using (public.owns_store(store_id)) with check (public.owns_store(store_id));

create policy "Public reads active store products" on public.products for select to anon, authenticated
  using (is_active and exists (select 1 from public.stores s where s.id = store_id and s.status = 'active'));
create policy "Owner manages products" on public.products for all to authenticated
  using (public.owns_store(store_id)) with check (public.owns_store(store_id));

create policy "Public reads store shipping" on public.shipping_rates for select to anon, authenticated
  using (exists (select 1 from public.stores s where s.id = store_id and s.status = 'active'));
create policy "Owner manages shipping" on public.shipping_rates for all to authenticated
  using (public.owns_store(store_id)) with check (public.owns_store(store_id));

create policy "Public reads store settings" on public.store_settings for select to anon, authenticated
  using (exists (select 1 from public.stores s where s.id = store_id and s.status = 'active'));
create policy "Owner manages store settings" on public.store_settings for all to authenticated
  using (public.owns_store(store_id)) with check (public.owns_store(store_id));

create policy "Owner manages payment methods" on public.payment_methods for all to authenticated
  using (public.owns_store(store_id)) with check (public.owns_store(store_id));

create policy "Owner reads orders" on public.orders for select to authenticated
  using (public.owns_store(store_id));
create policy "Owner updates orders" on public.orders for update to authenticated
  using (public.owns_store(store_id)) with check (public.owns_store(store_id));
create policy "Owner reads order items" on public.order_items for select to authenticated
  using (public.owns_store(store_id));

-- Grants for the new tenant tables and helpers.
grant usage on schema public to anon, authenticated, service_role;
grant all on public.stores to service_role;
grant select on public.stores to anon, authenticated;
grant select, update on public.stores to authenticated;
grant select, insert, update, delete on public.stores to service_role;
grant all on public.order_items to service_role;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;
grant select, insert, update, delete on public.stores to authenticated;

-- Public/read helpers used by the storefront.
create or replace function public.get_store_front(p_store_id uuid, p_store_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when s.id is null then jsonb_build_object('ok', false) else
    jsonb_build_object(
      'ok', true,
      'store', jsonb_build_object(
        'id', s.id, 'slug', s.slug, 'name', s.name,
        'plan', s.plan, 'status', s.status,
        'max_products', s.max_products, 'max_orders_per_month', s.max_orders_per_month,
        'max_images', s.max_images, 'max_categories', s.max_categories,
        'customer_emails_enabled', s.customer_emails_enabled,
        'accent_color', s.accent_color, 'remove_branding', s.remove_branding
      ),
      'settings', to_jsonb(se)
    )
  end
  from public.stores s
  left join public.store_settings se on se.store_id = s.id
  where (p_store_id is not null and s.id = p_store_id)
     or (p_store_id is null and s.slug = p_store_slug)
  limit 1;
$$;

create or replace function public.get_seller_store()
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.get_store_front(
    (select store_id from public.profiles where id = auth.uid()), null
  );
$$;

revoke all on function public.get_store_front(uuid, text) from public;
grant execute on function public.get_store_front(uuid, text) to anon, authenticated, service_role;
revoke all on function public.get_seller_store() from public;
grant execute on function public.get_seller_store() to authenticated;

drop function if exists public.get_checkout_flags();
create or replace function public.get_checkout_flags(p_store_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'cod_enabled', s.cash_on_delivery_enabled,
    'payment_page_enabled', s.payment_page_enabled,
    'manual_payment_available',
      s.payment_page_enabled
      and exists (select 1 from public.payment_methods pm where pm.store_id = s.store_id and pm.is_enabled = true)
  )
  from public.store_settings s where s.store_id = p_store_id;
$$;
revoke all on function public.get_checkout_flags(uuid) from public;
grant execute on function public.get_checkout_flags(uuid) to anon, authenticated;

drop function if exists public.get_public_payment_page(text);
create or replace function public.get_public_payment_page(p_store_slug text, p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true,
    'storeSlug', st.slug,
    'store', jsonb_build_object(
      'name', s.store_name, 'description', s.store_description,
      'logo_url', s.logo_url, 'contact_phone', s.contact_phone,
      'contact_email', s.contact_email
    ),
    'methods', coalesce((
      select jsonb_agg(jsonb_build_object(
        'label', pm.label, 'holder_name', pm.holder_name,
        'bank_name', pm.bank_name, 'account_number', pm.account_number,
        'instructions', pm.instructions
      ) order by pm.created_at, pm.id)
      from public.payment_methods pm
      where pm.store_id = st.id and pm.is_enabled = true
    ), '[]'::jsonb)
  )
  from public.stores st
  join public.store_settings s on s.store_id = st.id
  where st.slug = p_store_slug and st.status = 'active'
    and s.payment_page_enabled = true and s.payment_slug = p_slug;
$$;
revoke all on function public.get_public_payment_page(text, text) from public;
grant execute on function public.get_public_payment_page(text, text) to anon, authenticated;

drop function if exists public.regenerate_payment_slug();
create or replace function public.regenerate_payment_slug(p_store_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_slug text;
begin
  if not public.owns_store(p_store_id) then
    raise exception 'Not authorised.' using errcode = '42501';
  end if;
  update public.store_settings
  set payment_slug = encode(extensions.gen_random_bytes(16), 'hex')
  where store_id = p_store_id
  returning payment_slug into v_slug;
  return v_slug;
end;
$$;
revoke all on function public.regenerate_payment_slug(uuid) from public;
grant execute on function public.regenerate_payment_slug(uuid) to authenticated;

-- Storage: objects live at stores/<store_id>/<folder>/<file>.
create or replace function public.storage_store_id(p_path text)
returns uuid language plpgsql immutable as $$
begin
  return nullif(split_part(p_path, '/', 2), '')::uuid;
exception when others then return null;
end;
$$;
revoke all on function public.storage_store_id(text) from public;
grant execute on function public.storage_store_id(text) to authenticated;

drop policy if exists "Seller uploads store assets" on storage.objects;
drop policy if exists "Seller updates store assets" on storage.objects;
drop policy if exists "Seller deletes store assets" on storage.objects;
drop policy if exists "Seller lists store assets" on storage.objects;
create policy "Store owner uploads assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'store-assets' and split_part(name, '/', 1) = 'stores'
    and public.owns_store(public.storage_store_id(name)));
create policy "Store owner updates assets" on storage.objects for update to authenticated
  using (bucket_id = 'store-assets' and split_part(name, '/', 1) = 'stores'
    and public.owns_store(public.storage_store_id(name)))
  with check (bucket_id = 'store-assets' and split_part(name, '/', 1) = 'stores'
    and public.owns_store(public.storage_store_id(name)));
create policy "Store owner deletes assets" on storage.objects for delete to authenticated
  using (bucket_id = 'store-assets' and split_part(name, '/', 1) = 'stores'
    and public.owns_store(public.storage_store_id(name)));
create policy "Store owner lists assets" on storage.objects for select to authenticated
  using (bucket_id = 'store-assets' and split_part(name, '/', 1) = 'stores'
    and public.owns_store(public.storage_store_id(name)));

revoke all on function public.set_updated_at() from public;
revoke all on function public.create_store_defaults() from public;
revoke all on function public.enforce_product_limit() from public;
revoke all on function public.enforce_category_limit() from public;
revoke all on function public.prevent_cancelled_order_reopen() from public;
revoke all on function public.restore_cancelled_order_stock() from public;
