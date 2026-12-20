-- The first store was backfilled with plan = pro before plan limits were
-- centralised. Align its limits with the Pro plan; branding and customer
-- email switches stay as configured for the existing storefront.
update public.stores
set max_products = 60,
    max_orders_per_month = 400,
    max_images = 120,
    max_categories = 30,
    updated_at = now()
where slug = 'flex-store'
  and plan = 'pro'
  and (max_products <> 60 or max_orders_per_month <> 400
       or max_images <> 120 or max_categories <> 30);
