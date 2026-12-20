-- Row Level Security
-- Public users may read active catalogue data only.
-- The seller is the sole authenticated administrator.

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.shipping_rates enable row level security;
alter table public.store_settings enable row level security;
alter table public.payment_methods enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create or replace function public.is_seller()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_seller = true
  );
$$;

revoke all on function public.is_seller() from public;
grant execute on function public.is_seller() to authenticated, anon;

-- Profiles: a signed-in user can see their own row; the seller can see all.
create policy "Profiles are visible to the owner or seller"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid() or public.is_seller());

-- Categories: public read, seller management.
create policy "Categories are publicly readable"
  on public.categories
  for select
  to anon, authenticated
  using (true);

create policy "Seller manages categories"
  on public.categories
  for all
  to authenticated
  using (public.is_seller())
  with check (public.is_seller());

-- Products: only active products are public.
create policy "Active products are publicly readable"
  on public.products
  for select
  to anon, authenticated
  using (is_active = true);

create policy "Seller manages products"
  on public.products
  for all
  to authenticated
  using (public.is_seller())
  with check (public.is_seller());

-- Shipping rates are public because customers need to see delivery fees.
create policy "Shipping rates are publicly readable"
  on public.shipping_rates
  for select
  to anon, authenticated
  using (true);

create policy "Seller manages shipping rates"
  on public.shipping_rates
  for all
  to authenticated
  using (public.is_seller())
  with check (public.is_seller());

-- Storefront settings are public. No dashboard credentials are stored here.
create policy "Store settings are publicly readable"
  on public.store_settings
  for select
  to anon, authenticated
  using (true);

create policy "Seller manages store settings"
  on public.store_settings
  for all
  to authenticated
  using (public.is_seller())
  with check (public.is_seller());

-- Payment methods are never directly readable by the public. The public
-- payment page uses a sanitized security-definer function instead.
create policy "Seller manages payment methods"
  on public.payment_methods
  for all
  to authenticated
  using (public.is_seller())
  with check (public.is_seller());

-- Orders and items are private. Creation is performed by the trusted
-- Cloudflare Function using service_role and a security-definer RPC.
create policy "Seller reads orders"
  on public.orders
  for select
  to authenticated
  using (public.is_seller());

create policy "Seller updates orders"
  on public.orders
  for update
  to authenticated
  using (public.is_seller())
  with check (public.is_seller());

create policy "Seller reads order items"
  on public.order_items
  for select
  to authenticated
  using (public.is_seller());
