-- Local development seed only. `supabase db push` does not apply this file.
-- It creates enough data to exercise the storefront and checkout locally.

-- A configured delivery route so checkout is usable without visiting the
-- shipping page first. Production migrations leave every fee as NULL.
update public.shipping_rates
set home_fee_dzd = 600,
    pickup_fee_dzd = 400
where wilaya_code = 16;

update public.store_settings
set home_delivery_enabled = true,
    pickup_point_enabled = true,
    pickup_point_info = 'Pickup is available in central Algiers. The store will confirm the exact address by phone.',
    cash_on_delivery_enabled = true
where id = 1;

insert into public.categories (name, slug)
values ('Home and living', 'home-and-living')
on conflict (slug) do nothing;

insert into public.products (
  name,
  description,
  price_dzd,
  stock_quantity,
  category_id,
  is_active
)
select
  'Handwoven cotton scarf',
  'A lightweight cotton scarf woven locally. Approximately 180 × 70 cm. Colours may vary slightly.',
  2500,
  50,
  c.id,
  true
from public.categories c
where c.slug = 'home-and-living'
  and not exists (
    select 1 from public.products p where p.name = 'Handwoven cotton scarf'
  );
