-- Per-store recipient for new-order notifications. Kept separate from the
-- public contact email so storefront visitors do not control order routing.
alter table public.store_settings
  add column if not exists notification_email text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'store_settings_notification_email_valid') then
    alter table public.store_settings
      add constraint store_settings_notification_email_valid
      check (
        notification_email is null
        or btrim(notification_email) = ''
        or notification_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      );
  end if;
end $$;

comment on column public.store_settings.notification_email is
  'Recipient for new-order emails. Falls back to the store owner account email, then the public contact email.';
