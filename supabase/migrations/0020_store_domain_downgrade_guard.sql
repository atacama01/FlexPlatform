-- Align the database guard with the platform API: a Free store cannot retain
-- any store_domains row, including one in cleanup_failed. Cleanup must finish
-- and the row must be deleted before a Starter/Pro store is downgraded.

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
