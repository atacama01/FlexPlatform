-- Seller control over the storefront mascot: on/off plus an art preset.
alter table public.stores
  add column if not exists mascot_enabled boolean not null default true,
  add column if not exists mascot_pack text not null default 'flexy';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'stores_mascot_pack_valid') then
    alter table public.stores
      add constraint stores_mascot_pack_valid
      check (mascot_pack in (
        'flexy', 'wassel', 'sneaker', 'robodrop', 'chick', 'berrad', 'cat',
        'hanger', 'phone', 'perfume', 'camel', 'fennec', 'date'
      ));
  end if;
end $$;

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
        'accent_color', s.accent_color, 'remove_branding', s.remove_branding,
        'theme_primary_color', s.theme_primary_color,
        'theme_secondary_color', s.theme_secondary_color,
        'theme_accent_color', s.theme_accent_color,
        'mascot_enabled', s.mascot_enabled,
        'mascot_pack', s.mascot_pack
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
