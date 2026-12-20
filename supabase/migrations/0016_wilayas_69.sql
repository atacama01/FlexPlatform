-- Extend the shipping list to the 69 wilayas used by the store and align the
-- English labels with the canonical names. Existing fees and orders are left
-- untouched: new rows start with NULL fees, so checkout stays blocked until a
-- seller configures a route.

alter table public.shipping_rates
  drop constraint if exists shipping_wilaya_code_range;

alter table public.shipping_rates
  add constraint shipping_wilaya_code_range check (wilaya_code between 1 and 69);

-- Rename legacy labels only when the store does not already use the new name,
-- so the per-store (store_id, wilaya_name) unique constraint stays intact.
update public.shipping_rates as sr
set wilaya_name = v.new_name
from (values
  (10, 'Bouira', 'Bouïra'),
  (16, 'Alger', 'Algiers'),
  (34, 'Bordj Bou Arreridj', 'Bordj Bou Arréridj'),
  (58, 'El Meniaa', 'El Menia')
) as v(code, old_name, new_name)
where sr.wilaya_code = v.code
  and sr.wilaya_name = v.old_name
  and not exists (
    select 1 from public.shipping_rates existing
    where existing.store_id = sr.store_id
      and existing.wilaya_name = v.new_name
  );

-- Add the 11 additional wilayas to every store. Blank fees keep them inactive
-- in checkout until the seller edits shipping rates.
insert into public.shipping_rates (store_id, wilaya_code, wilaya_name, home_fee_dzd, pickup_fee_dzd)
select s.id, v.code, v.name, null, null
from public.stores s
cross join (values
  (59, 'Aflou'),
  (60, 'Barika'),
  (61, 'El Kantara'),
  (62, 'Bir El Ater'),
  (63, 'El Aricha'),
  (64, 'Ksar Chellala'),
  (65, 'Aïn Ouessara'),
  (66, 'Messaad'),
  (67, 'Ksar El Boukhari'),
  (68, 'Bou Saâda'),
  (69, 'El Abiodh Sidi Cheikh')
) as v(code, name)
where not exists (
  select 1 from public.shipping_rates sr
  where sr.store_id = s.id
    and sr.wilaya_code = v.code
)
and not exists (
  select 1 from public.shipping_rates sr
  where sr.store_id = s.id
    and sr.wilaya_name = v.name
)
on conflict (store_id, wilaya_code) do nothing;
