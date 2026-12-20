-- Flex Store initial schema
-- All money is stored as whole Algerian dinars (DZD) in integer columns.

create extension if not exists pgcrypto with schema extensions;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'order_status') then
    create type public.order_status as enum (
      'NEW', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'delivery_method') then
    create type public.delivery_method as enum ('HOME', 'PICKUP');
  end if;
  if not exists (select 1 from pg_type where typname = 'payment_method') then
    create type public.payment_method as enum ('COD', 'MANUAL');
  end if;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  is_seller boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  created_at timestamptz not null default now(),
  constraint categories_name_length check (char_length(btrim(name)) between 1 and 80),
  constraint categories_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  price_dzd integer not null,
  image_url text,
  category_id uuid references public.categories (id) on delete set null,
  stock_quantity integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_name_length check (char_length(btrim(name)) between 1 and 200),
  constraint products_description_length check (char_length(description) <= 5000),
  constraint products_price_range check (price_dzd between 0 and 1000000),
  constraint products_stock_range check (stock_quantity between 0 and 1000000)
);

create table public.shipping_rates (
  wilaya_code smallint primary key,
  wilaya_name text not null unique,
  home_fee_dzd integer,
  pickup_fee_dzd integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipping_wilaya_code_range check (wilaya_code between 1 and 58),
  constraint shipping_home_fee_range check (
    home_fee_dzd is null or home_fee_dzd between 0 and 1000000
  ),
  constraint shipping_pickup_fee_range check (
    pickup_fee_dzd is null or pickup_fee_dzd between 0 and 1000000
  )
);

create table public.store_settings (
  id smallint primary key default 1,
  store_name text not null default 'Flex Store',
  store_description text not null default '',
  logo_url text,
  contact_phone text,
  contact_email text,
  currency text not null default 'DZD',
  is_open boolean not null default true,
  closed_message text not null default 'Our store is temporarily closed. Please check back soon.',
  home_delivery_enabled boolean not null default true,
  pickup_point_enabled boolean not null default false,
  pickup_point_info text,
  cash_on_delivery_enabled boolean not null default false,
  payment_page_enabled boolean not null default false,
  payment_slug text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_settings_singleton check (id = 1),
  constraint store_settings_currency check (currency = 'DZD'),
  constraint store_settings_name_length check (char_length(btrim(store_name)) between 1 and 120),
  constraint store_settings_description_length check (char_length(store_description) <= 2000),
  constraint store_settings_closed_message_length check (char_length(closed_message) <= 1000)
);

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  holder_name text not null,
  bank_name text,
  account_number text not null,
  instructions text,
  is_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_methods_label_length check (char_length(btrim(label)) between 1 and 80),
  constraint payment_methods_holder_length check (char_length(btrim(holder_name)) between 1 and 160),
  constraint payment_methods_account_length check (char_length(btrim(account_number)) between 1 and 120),
  constraint payment_methods_instructions_length check (char_length(coalesce(instructions, '')) <= 1000)
);

create sequence public.order_number_seq start with 1 increment by 1;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  idempotency_key uuid not null unique,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  wilaya_code smallint not null references public.shipping_rates (wilaya_code),
  wilaya_name text not null,
  commune text not null,
  delivery_address text not null,
  delivery_method public.delivery_method not null,
  pickup_point_info text,
  notes text,
  payment_method public.payment_method not null,
  subtotal_dzd integer not null,
  shipping_fee_dzd integer not null,
  total_dzd integer not null,
  status public.order_status not null default 'NEW',
  internal_notes text not null default '',
  stock_restored boolean not null default false,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_customer_name_length check (char_length(btrim(customer_name)) between 2 and 120),
  constraint orders_phone_length check (char_length(customer_phone) between 8 and 20),
  constraint orders_commune_length check (char_length(btrim(commune)) between 2 and 100),
  constraint orders_address_length check (char_length(btrim(delivery_address)) between 5 and 300),
  constraint orders_notes_length check (char_length(coalesce(notes, '')) <= 1000),
  constraint orders_internal_notes_length check (char_length(internal_notes) <= 5000),
  constraint orders_subtotal_range check (subtotal_dzd between 0 and 2000000000),
  constraint orders_shipping_range check (shipping_fee_dzd between 0 and 1000000),
  constraint orders_total_range check (total_dzd between 0 and 2000000000),
  constraint orders_total_matches check (total_dzd = subtotal_dzd + shipping_fee_dzd)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  unit_price_dzd integer not null,
  quantity integer not null,
  line_total_dzd integer not null,
  created_at timestamptz not null default now(),
  constraint order_items_product_name_length check (char_length(product_name) between 1 and 200),
  constraint order_items_unit_price_range check (unit_price_dzd between 0 and 1000000),
  constraint order_items_quantity_range check (quantity between 1 and 999),
  constraint order_items_line_total_matches check (
    line_total_dzd = unit_price_dzd * quantity
  )
);

create index products_public_catalog_idx
  on public.products (is_active, created_at desc);
create index products_category_idx on public.products (category_id);
create index orders_created_at_idx on public.orders (created_at desc);
create index orders_status_created_idx on public.orders (status, created_at desc);
create index orders_phone_idx on public.orders (customer_phone);
create index orders_rate_limit_idx on public.orders (ip_hash, created_at desc)
  where ip_hash is not null;
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);
create index payment_methods_enabled_idx on public.payment_methods (is_enabled);
