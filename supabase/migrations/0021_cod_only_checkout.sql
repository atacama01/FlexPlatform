-- MVP checkout uses pay-on-delivery only. Keep historical MANUAL orders and
-- payment method records intact; this only makes the live setting consistent.

update public.store_settings
set cash_on_delivery_enabled = true,
    updated_at = now()
where not cash_on_delivery_enabled;

alter table public.store_settings
  alter column cash_on_delivery_enabled set default true;
