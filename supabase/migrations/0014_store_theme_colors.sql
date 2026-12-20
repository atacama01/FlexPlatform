-- Per-store branding colors (seller-chosen). Primary drives main actions/brand,
-- secondary drives supporting surfaces, accent is used sparingly for highlights.
alter table public.stores
  add column if not exists theme_primary_color text not null default '#1f6a5a',
  add column if not exists theme_secondary_color text not null default '#dcebe7',
  add column if not exists theme_accent_color text not null default '#e29a4a';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'stores_theme_primary_color_format') then
    alter table public.stores
      add constraint stores_theme_primary_color_format
      check (theme_primary_color ~ '^#[0-9a-fA-F]{6}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'stores_theme_secondary_color_format') then
    alter table public.stores
      add constraint stores_theme_secondary_color_format
      check (theme_secondary_color ~ '^#[0-9a-fA-F]{6}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'stores_theme_accent_color_format') then
    alter table public.stores
      add constraint stores_theme_accent_color_format
      check (theme_accent_color ~ '^#[0-9a-fA-F]{6}$');
  end if;
end $$;

-- Preserve the original Flex Store look.
update public.stores
set theme_primary_color = '#0f5e83',
    theme_secondary_color = '#d8e7f0',
    theme_accent_color = '#e6a85c',
    updated_at = now()
where slug = 'flex-store';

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
        'theme_accent_color', s.theme_accent_color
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
