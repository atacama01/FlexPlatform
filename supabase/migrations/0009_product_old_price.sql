-- Optional old/compare-at price for discounts.
alter table public.products
  add column if not exists old_price_dzd integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_old_price_dzd_range'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_old_price_dzd_range
      check (old_price_dzd is null or (old_price_dzd > 0 and old_price_dzd <= 1000000));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_old_price_greater_than_price'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_old_price_greater_than_price
      check (old_price_dzd is null or old_price_dzd > price_dzd);
  end if;
end;
$$;

comment on column public.products.old_price_dzd is
  'Optional compare-at/original price in whole DZD. When set (and greater than price_dzd), UI shows a discount.';
