-- Ensure the public hostname resolver always returns one JSON object.
-- PostgREST returns null when a set-returning SQL function produces no rows;
-- an explicit ok=false response is safer for the storefront loader.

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
        'mascot_pack', s.mascot_pack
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
