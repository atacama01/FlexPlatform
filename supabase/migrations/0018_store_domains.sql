-- Seller-owned custom domains (Starter/Pro only).
-- One active mapping per store; hostnames are globally unique and only an
-- active domain can resolve to a storefront.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'store_domain_status') then
    create type public.store_domain_status as enum (
      'pending_dns', 'active', 'error', 'cleanup_failed'
    );
  end if;
end $$;

create table if not exists public.store_domains (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null unique references public.stores (id) on delete cascade,
  hostname text not null unique,
  status public.store_domain_status not null default 'pending_dns',
  txt_name text,
  txt_value text,
  last_error text,
  attached_at timestamptz not null default now(),
  activated_at timestamptz,
  cleanup_failed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint store_domains_hostname_format check (
    hostname ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?){2,}$'
    and char_length(hostname) <= 253
  ),
  constraint store_domains_last_error_length check (
    last_error is null or char_length(last_error) <= 1000
  )
);

create index if not exists store_domains_status_idx
  on public.store_domains (status);

alter table public.store_domains enable row level security;

drop policy if exists "Sellers read their own domain" on public.store_domains;
create policy "Sellers read their own domain" on public.store_domains
  for select to authenticated
  using (exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_user_id = (select auth.uid())
  ));

revoke all on public.store_domains from anon, authenticated;
grant select on public.store_domains to authenticated;
grant all on public.store_domains to service_role;

-- Authoritative plan gate. Even a direct service-role write cannot give a free
-- store a custom domain.
create or replace function public.enforce_store_domain_plan()
returns trigger language plpgsql set search_path = '' as $$
declare v_plan public.store_plan;
begin
  select plan into v_plan from public.stores where id = new.store_id;
  if v_plan is null or v_plan = 'free' then
    raise exception 'Custom domains require Starter or Pro.' using errcode = 'check_violation';
  end if;
  new.hostname := lower(btrim(new.hostname));
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists enforce_store_domain_plan on public.store_domains;
create trigger enforce_store_domain_plan
  before insert or update of store_id, hostname on public.store_domains
  for each row execute function public.enforce_store_domain_plan();

-- Downgrade safety: a Free store must not keep any custom-domain mapping.
-- The platform API detaches from Cloudflare first, then deletes the row.
-- This trigger blocks accidental direct downgrades that would orphan a domain,
-- including retryable cleanup_failed rows.
create or replace function public.prevent_free_plan_with_domain()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.plan = 'free' and old.plan <> 'free' then
    if exists (
      select 1 from public.store_domains d
      where d.store_id = new.id
    ) then
      raise exception 'Remove the custom domain before downgrading to Free.'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_free_plan_with_domain on public.stores;
create trigger prevent_free_plan_with_domain
  before update of plan on public.stores
  for each row execute function public.prevent_free_plan_with_domain();

-- Public hostname resolver. Returns ok=false for anything other than an
-- active domain so unknown, pending and detached hosts have no storefallback.
create or replace function public.get_store_front_by_host(p_hostname text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with resolved as (
    select s.*, d.hostname as custom_domain
    from public.store_domains d
    join public.stores s on s.id = d.store_id
    where d.hostname = lower(btrim(p_hostname))
      and d.status = 'active'
      and s.status = 'active'
    limit 1
  )
  select case when resolved.id is null then jsonb_build_object('ok', false) else
    jsonb_build_object(
      'ok', true,
      'store', jsonb_build_object(
        'id', resolved.id, 'slug', resolved.slug, 'name', resolved.name,
        'plan', resolved.plan, 'status', resolved.status,
        'max_products', resolved.max_products,
        'max_orders_per_month', resolved.max_orders_per_month,
        'max_images', resolved.max_images, 'max_categories', resolved.max_categories,
        'customer_emails_enabled', resolved.customer_emails_enabled,
        'accent_color', resolved.accent_color, 'remove_branding', resolved.remove_branding,
        'theme_primary_color', resolved.theme_primary_color,
        'theme_secondary_color', resolved.theme_secondary_color,
        'theme_accent_color', resolved.theme_accent_color,
        'mascot_enabled', resolved.mascot_enabled,
        'mascot_pack', resolved.mascot_pack
      ),
      'settings', to_jsonb(se),
      'custom_domain', resolved.custom_domain
    )
  end
  from resolved
  left join public.store_settings se on se.store_id = resolved.id;
$$;

revoke all on function public.get_store_front_by_host(text) from public;
grant execute on function public.get_store_front_by_host(text) to anon, authenticated, service_role;

-- Expose active hostname for payment links/QR codes and branded storefront.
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
