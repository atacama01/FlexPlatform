-- Optional landing hero image for the animated product page.
-- Kept separate from the gallery so existing cards/order summaries are unchanged.

alter table public.products
  add column if not exists landing_image_url text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_landing_image_url_format'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_landing_image_url_format
      check (
        landing_image_url is null
        or landing_image_url ~* '^https?://'
      );
  end if;
end;
$$;

comment on column public.products.landing_image_url is
  'Optional hero image for the product landing page. PNG with transparency is recommended.';
