-- Hardening seller privileges on public.stores.
--
-- Sellers may only update their own storefront settings columns from the
-- dashboard (src/pages/admin/settings/form.tsx). Plan, limits, status, owner,
-- slug, customer emails and branding removal are controlled by server-side
-- service-role APIs. Column-level UPDATE grants enforce this even if a client
-- crafts a direct Data API request.
--
-- Whenever a new seller-editable column is added to public.stores, it must be
-- added explicitly to the UPDATE grant list below and tested in
-- supabase/tests/stores_seller_update_hardening.sql.

revoke all on public.stores from public, anon, authenticated;

grant select on public.stores to anon, authenticated;
grant update (
  name,
  theme_primary_color,
  theme_secondary_color,
  theme_accent_color,
  accent_color,
  mascot_enabled,
  mascot_pack,
  font_family,
  font_scope
) on public.stores to authenticated;

-- service_role bypasses RLS and remains unrestricted for platform APIs.
grant all on public.stores to service_role;

drop policy if exists "Owner manages store" on public.stores;
create policy "Owner updates allowed settings" on public.stores
  for update to authenticated
  using (public.owns_store(id))
  with check (public.owns_store(id));
