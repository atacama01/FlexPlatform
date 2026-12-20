-- Explicit table privileges.
--
-- Newer hosted Supabase projects do not always apply default privileges to
-- tables created by the migration role. RLS policies alone are not enough:
-- Postgres also requires table-level GRANTs. Keep these explicit so a fresh
-- project and an existing one behave identically.

grant usage on schema public to anon, authenticated, service_role;

-- service_role bypasses RLS and is used by the Cloudflare order Function.
grant all on public.profiles to service_role;
grant all on public.categories to service_role;
grant all on public.products to service_role;
grant all on public.shipping_rates to service_role;
grant all on public.store_settings to service_role;
grant all on public.payment_methods to service_role;
grant all on public.orders to service_role;
grant all on public.order_items to service_role;
grant usage, select on sequence public.order_number_seq to service_role;

-- Anonymous storefront reads. RLS further limits products to active rows.
grant select on public.categories to anon, authenticated;
grant select on public.products to anon, authenticated;
grant select on public.shipping_rates to anon, authenticated;
grant select on public.store_settings to anon, authenticated;

-- Seller dashboard. RLS restricts every row to profiles.is_seller = true.
grant select on public.profiles to authenticated;
grant insert, update, delete on public.categories to authenticated;
grant insert, update, delete on public.products to authenticated;
grant insert, update, delete on public.shipping_rates to authenticated;
grant update on public.store_settings to authenticated;
grant select, insert, update, delete on public.payment_methods to authenticated;
grant select, update on public.orders to authenticated;
grant select, update on public.order_items to authenticated;
