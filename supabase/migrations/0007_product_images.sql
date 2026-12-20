-- Multiple product photos. The legacy image_url column is kept as the main
-- image mirror so existing cards, cart rows, and order summaries need no change.

alter table public.products
  add column if not exists image_urls text[];

-- Backfill only products that have never had a gallery value. Removing an
-- image later stores an empty array, so this update stays safe if re-run.
update public.products
set image_urls = array[image_url]
where image_urls is null and image_url is not null;

update public.products
set image_urls = '{}'::text[]
where image_urls is null;

-- SQLite-style array slicing is not used here; Postgres array subscripts are
-- one-based. Keep the first six entries if a product already has more.
update public.products
set image_urls = image_urls[1:6]
where cardinality(image_urls) > 6;

alter table public.products
  alter column image_urls set default '{}'::text[],
  alter column image_urls set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_image_urls_length'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_image_urls_length
      check (
        cardinality(image_urls) <= 6
        and array_position(image_urls, null) is null
      );
  end if;
end;
$$;

comment on column public.products.image_urls is
  'Up to six public image URLs in display order; image_url mirrors the first entry.';
