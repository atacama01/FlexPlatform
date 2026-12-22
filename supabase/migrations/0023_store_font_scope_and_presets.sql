-- Extend the seller font pairings and add a scope (all text vs titles only).
alter table public.stores
  drop constraint if exists stores_font_family_valid;

alter table public.stores
  add constraint stores_font_family_valid
  check (font_family in (
    'default', 'elegant', 'modern', 'minimal', 'bold', 'soft',
    'classic', 'artistic', 'creative'
  ));

alter table public.stores
  add column if not exists font_scope text not null default 'all';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'stores_font_scope_valid') then
    alter table public.stores
      add constraint stores_font_scope_valid
      check (font_scope in ('all', 'titles'));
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
        'mascot_pack', s.mascot_pack,
        'font_family', s.font_family,
        'font_scope', s.font_scope
      ),
      'settings', to_jsonb(se),
      'custom_domain', d.hostname
    )
  end
  from public.stores s
  left join public.store_settings se on se.store_id = s.id
  left join public.store_domains d on d.store_id = s.id and d.status = 'active'
  where (p_store_id is not null and s.id = p_store_id)
     or (p_store_id is null and s.slug = p_store_slug)
  limit 1;
$$;

revoke all on function public.get_store_front(uuid, text) from public;
grant execute on function public.get_store_front(uuid, text) to anon, authenticated, service_role;

create or replace function public.get_store_front_by_host(p_hostname text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object(
      'ok', true,
      'store', jsonb_build_object(
        'id', s.id, 'slug', s.slug, 'name', s.name,
        'plan', s.plan, 'status', s.status,
        'max_products', s.max_products,
        'max_orders_per_month', s.max_orders_per_month,
        'max_images', s.max_images, 'max_categories', s.max_categories,
        'customer_emails_enabled', s.customer_emails_enabled,
        'accent_color', s.accent_color, 'remove_branding', s.remove_branding,
        'theme_primary_color', s.theme_primary_color,
        'theme_secondary_color', s.theme_secondary_color,
        'theme_accent_color', s.theme_accent_color,
        'mascot_enabled', s.mascot_enabled,
        'mascot_pack', s.mascot_pack,
        'font_family', s.font_family,
        'font_scope', s.font_scope
      ),
      'settings', to_jsonb(se),
      'custom_domain', d.hostname
    )
    from public.store_domains d
    join public.stores s on s.id = d.store_id
    left join public.store_settings se on se.store_id = s.id
    where d.hostname = lower(btrim(p_hostname))
      and d.status = 'active'
      and s.status = 'active'
    limit 1
  ), jsonb_build_object('ok', false));
$$;

revoke all on function public.get_store_front_by_host(text) from public;
grant execute on function public.get_store_front_by_host(text) to anon, authenticated, service_role;
