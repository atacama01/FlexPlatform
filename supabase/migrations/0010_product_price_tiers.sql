-- Tiered/bundle pricing for products.
-- A product keeps its base price as the 1-unit price. Up to 3 optional offers
-- (quantity >= 2, total price) give a bundle total; offers apply only when the
-- customer explicitly selects one.

alter table public.products
  add column if not exists price_tiers jsonb not null default '[]'::jsonb;

alter table public.products
  drop constraint if exists products_price_tiers_shape;
alter table public.products
  add constraint products_price_tiers_shape
  check (jsonb_typeof(price_tiers) = 'array' and jsonb_array_length(price_tiers) <= 3);

create or replace function public.validate_product_price_tiers()
returns trigger
language plpgsql
as $$
declare
  v_item jsonb;
  v_qty integer;
  v_total integer;
  v_seen integer[] := '{}';
begin
  if new.price_tiers is null then
    new.price_tiers := '[]'::jsonb;
  end if;

  if jsonb_typeof(new.price_tiers) <> 'array' then
    raise exception 'price_tiers must be an array.' using errcode = '22023';
  end if;

  if jsonb_array_length(new.price_tiers) > 3 then
    raise exception 'A product can have at most 3 price offers.' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(new.price_tiers)
  loop
    if jsonb_typeof(v_item) <> 'object'
       or not (v_item ? 'quantity')
       or not (v_item ? 'total_dzd')
       or jsonb_typeof(v_item -> 'quantity') <> 'number'
       or jsonb_typeof(v_item -> 'total_dzd') <> 'number'
       or (v_item ->> 'quantity') !~ '^\d+$'
       or (v_item ->> 'total_dzd') !~ '^\d+$' then
      raise exception 'Each price offer must have integer quantity and total_dzd.' using errcode = '22023';
    end if;

    v_qty := (v_item ->> 'quantity')::integer;
    v_total := (v_item ->> 'total_dzd')::integer;

    if v_qty < 2 or v_qty > 99 then
      raise exception 'Offer quantity must be between 2 and 99.' using errcode = '22023';
    end if;

    if v_total < 1 or v_total > 1000000 then
      raise exception 'Offer price must be between 1 and 1000000 DZD.' using errcode = '22023';
    end if;

    if v_qty = any(v_seen) then
      raise exception 'Offer quantities must be unique.' using errcode = '22023';
    end if;
    v_seen := array_append(v_seen, v_qty);

    if new.price_dzd is not null and v_total >= new.price_dzd * v_qty then
      raise exception 'An offer total must be less than the base price multiplied by quantity.' using errcode = '22023';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists products_validate_price_tiers on public.products;
create trigger products_validate_price_tiers
  before insert or update of price_dzd, price_tiers on public.products
  for each row execute function public.validate_product_price_tiers();

revoke all on function public.validate_product_price_tiers() from public;

-- Store the selected offer on order items so receipts remain exact even if the
-- seller changes offers later.
alter table public.order_items
  add column if not exists offer_quantity integer,
  add column if not exists offer_total_dzd integer;

-- Replace the old strict line_total = unit_price * quantity rule so bundle
-- offers can store their actual charged total while keeping base-line integrity.
alter table public.order_items
  drop constraint if exists order_items_line_total_matches;
alter table public.order_items
  drop constraint if exists order_items_offer_shape;
alter table public.order_items
  add constraint order_items_line_total_matches
  check (
    (
      offer_quantity is null
      and offer_total_dzd is null
      and line_total_dzd = unit_price_dzd * quantity
    )
    or (
      offer_quantity between 2 and 99
      and offer_total_dzd between 1 and 1000000
      and quantity = offer_quantity
      and line_total_dzd = offer_total_dzd
    )
  );

-- Canonical order JSON returned to the API and used by the success page.
create or replace function public.order_payload(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id,
    'order_number', o.order_number,
    'customer_name', o.customer_name,
    'customer_phone', o.customer_phone,
    'customer_email', o.customer_email,
    'wilaya_code', o.wilaya_code,
    'wilaya_name', o.wilaya_name,
    'commune', o.commune,
    'delivery_address', o.delivery_address,
    'delivery_method', o.delivery_method,
    'pickup_point_info', o.pickup_point_info,
    'notes', o.notes,
    'payment_method', o.payment_method,
    'subtotal_dzd', o.subtotal_dzd,
    'shipping_fee_dzd', o.shipping_fee_dzd,
    'total_dzd', o.total_dzd,
    'status', o.status,
    'created_at', o.created_at,
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'product_name', oi.product_name,
            'unit_price_dzd', oi.unit_price_dzd,
            'quantity', oi.quantity,
            'line_total_dzd', oi.line_total_dzd,
            'offer_quantity', oi.offer_quantity,
            'offer_total_dzd', oi.offer_total_dzd
          )
          order by oi.created_at, oi.id
        )
        from public.order_items oi
        where oi.order_id = o.id
      ),
      '[]'::jsonb
    )
  )
  from public.orders o
  where o.id = p_order_id;
$$;

revoke all on function public.order_payload(uuid) from public;

create or replace function public.create_order(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.store_settings%rowtype;
  v_product public.products%rowtype;
  v_rate public.shipping_rates%rowtype;
  v_idempotency_key uuid;
  v_existing_id uuid;
  v_items jsonb;
  v_order_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_tier jsonb;
  v_customer_name text := btrim(coalesce(p_payload ->> 'customer_name', ''));
  v_customer_phone text := btrim(coalesce(p_payload ->> 'customer_phone', ''));
  v_customer_email text := nullif(btrim(coalesce(p_payload ->> 'customer_email', '')), '');
  v_wilaya_code integer;
  v_commune text := btrim(coalesce(p_payload ->> 'commune', ''));
  v_address text := btrim(coalesce(p_payload ->> 'delivery_address', ''));
  v_delivery_method public.delivery_method;
  v_payment_method public.payment_method;
  v_notes text := nullif(btrim(coalesce(p_payload ->> 'notes', '')), '');
  v_ip_hash text := nullif(btrim(coalesce(p_payload ->> 'ip_hash', '')), '');
  v_subtotal integer := 0;
  v_shipping integer := 0;
  v_total integer := 0;
  v_quantity integer;
  v_tier_quantity integer;
  v_line_total integer;
  v_order_id uuid;
  v_order_number text;
  v_expected_subtotal integer;
  v_expected_shipping integer;
  v_recent_orders integer;
  v_pickup_info text;
begin
  begin
    v_idempotency_key := (p_payload ->> 'idempotency_key')::uuid;
  exception when others then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_REQUEST',
      'message', 'The order request was invalid.'
    );
  end;

  perform pg_advisory_xact_lock(hashtext(v_idempotency_key::text));

  select id into v_existing_id
  from public.orders
  where idempotency_key = v_idempotency_key;

  if v_existing_id is not null then
    return jsonb_build_object(
      'ok', true,
      'order', public.order_payload(v_existing_id)
    );
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if not found then
    return jsonb_build_object(
      'ok', false, 'code', 'STORE_NOT_READY',
      'message', 'The store is not configured yet.'
    );
  end if;

  if not v_settings.is_open then
    return jsonb_build_object(
      'ok', false, 'code', 'STORE_CLOSED',
      'message', 'The store is temporarily closed. Please try again later.'
    );
  end if;

  if v_ip_hash is not null then
    select count(*) into v_recent_orders
    from public.orders
    where ip_hash = v_ip_hash
      and created_at > now() - interval '15 minutes';

    if v_recent_orders >= 10 then
      return jsonb_build_object(
        'ok', false, 'code', 'RATE_LIMITED',
        'message', 'Too many orders were submitted recently. Please wait a few minutes and try again.'
      );
    end if;
  end if;

  if jsonb_typeof(p_payload -> 'items') <> 'array'
     or jsonb_array_length(p_payload -> 'items') = 0 then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_ITEMS',
      'message', 'Your cart is empty.'
    );
  end if;

  if jsonb_array_length(p_payload -> 'items') > 20 then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_ITEMS',
      'message', 'An order can contain at most 20 different products.'
    );
  end if;

  begin
    select jsonb_agg(
      jsonb_build_object(
        'product_id', normalized.product_id,
        'quantity', normalized.quantity,
        'tier_quantity', normalized.tier_quantity
      )
    )
    into v_items
    from (
      select
        (value ->> 'product_id')::uuid as product_id,
        sum((value ->> 'quantity')::integer) as quantity,
        case
          when coalesce(nullif(btrim(value ->> 'tier_quantity'), ''), '1') = '1' then null
          else (value ->> 'tier_quantity')::integer
        end as tier_quantity
      from jsonb_array_elements(p_payload -> 'items')
      group by 1, 3
    ) normalized;
  exception when others then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_ITEMS',
      'message', 'One or more cart items were invalid.'
    );
  end;

  if v_items is null
     or exists (
       select 1
       from jsonb_array_elements(v_items) item
       where (item ->> 'quantity')::integer < 1
          or (item ->> 'quantity')::integer > 99
          or (
            item -> 'tier_quantity' is not null
            and item -> 'tier_quantity' <> 'null'::jsonb
            and (
              (item ->> 'tier_quantity')::integer < 2
              or (item ->> 'tier_quantity')::integer > 99
            )
          )
     ) then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_ITEMS',
      'message', 'One or more item quantities were invalid.'
    );
  end if;

  begin
    v_wilaya_code := (p_payload ->> 'wilaya_code')::integer;
    v_delivery_method := (p_payload ->> 'delivery_method')::public.delivery_method;
    v_payment_method := (p_payload ->> 'payment_method')::public.payment_method;
  exception when others then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_REQUEST',
      'message', 'The delivery or payment selection was invalid.'
    );
  end;

  if char_length(v_customer_name) < 2 or char_length(v_customer_name) > 120 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CUSTOMER', 'message', 'Enter a valid full name.');
  end if;

  if v_customer_phone !~ '^(0[2-4][0-9]{7}|0[5-7][0-9]{8})$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CUSTOMER', 'message', 'Enter a valid Algerian phone number.');
  end if;

  if char_length(v_commune) < 2 or char_length(v_commune) > 100 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CUSTOMER', 'message', 'Enter a valid commune.');
  end if;

  if char_length(v_address) < 5 or char_length(v_address) > 300 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CUSTOMER', 'message', 'Enter a detailed delivery address.');
  end if;

  if char_length(coalesce(v_notes, '')) > 1000 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CUSTOMER', 'message', 'Order notes are too long.');
  end if;

  if v_customer_email is not null and char_length(v_customer_email) > 254 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CUSTOMER', 'message', 'Enter a valid email address.');
  end if;

  select * into v_rate
  from public.shipping_rates
  where wilaya_code = v_wilaya_code;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'SHIPPING_UNAVAILABLE', 'message', 'Delivery is not available to the selected wilaya.');
  end if;

  if v_delivery_method = 'HOME'::public.delivery_method then
    if not v_settings.home_delivery_enabled or v_rate.home_fee_dzd is null then
      return jsonb_build_object('ok', false, 'code', 'SHIPPING_UNAVAILABLE', 'message', 'Home delivery is not available to the selected wilaya.');
    end if;
    v_shipping := v_rate.home_fee_dzd;
    v_pickup_info := null;
  else
    if not v_settings.pickup_point_enabled or v_rate.pickup_fee_dzd is null then
      return jsonb_build_object('ok', false, 'code', 'SHIPPING_UNAVAILABLE', 'message', 'Pickup delivery is not available to the selected wilaya.');
    end if;
    v_shipping := v_rate.pickup_fee_dzd;
    v_pickup_info := nullif(btrim(coalesce(v_settings.pickup_point_info, '')), '');
  end if;

  if v_payment_method = 'COD'::public.payment_method then
    if not v_settings.cash_on_delivery_enabled then
      return jsonb_build_object('ok', false, 'code', 'PAYMENT_UNAVAILABLE', 'message', 'Cash on delivery is not currently available.');
    end if;
  else
    if not v_settings.payment_page_enabled
       or not exists (select 1 from public.payment_methods where is_enabled = true) then
      return jsonb_build_object('ok', false, 'code', 'PAYMENT_UNAVAILABLE', 'message', 'Manual payment is not currently available.');
    end if;
  end if;

  -- Lock all referenced products in a deterministic order to avoid deadlocks.
  perform 1
  from public.products p
  where p.id in (
    select distinct (item ->> 'product_id')::uuid
    from jsonb_array_elements(v_items) item
  )
  order by p.id
  for update;

  for v_item in select * from jsonb_array_elements(v_items)
  loop
    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid;

    if not found or not v_product.is_active then
      return jsonb_build_object(
        'ok', false, 'code', 'PRODUCT_UNAVAILABLE',
        'message', 'One or more products are no longer available. Please review your cart.'
      );
    end if;

    v_quantity := (v_item ->> 'quantity')::integer;
    if v_item -> 'tier_quantity' is null or v_item -> 'tier_quantity' = 'null'::jsonb then
      v_tier_quantity := null;
    else
      v_tier_quantity := (v_item ->> 'tier_quantity')::integer;
    end if;

    if v_tier_quantity is null then
      v_line_total := v_product.price_dzd * v_quantity;
    else
      select value into v_tier
      from jsonb_array_elements(coalesce(v_product.price_tiers, '[]'::jsonb)) value
      where (value ->> 'quantity')::integer = v_tier_quantity
      limit 1;

      if v_tier is null then
        return jsonb_build_object(
          'ok', false, 'code', 'PRICE_CHANGED',
          'message', 'Product offers have changed. Please review your cart and try again.'
        );
      end if;

      if v_quantity <> v_tier_quantity then
        return jsonb_build_object(
          'ok', false, 'code', 'PRICE_CHANGED',
          'message', 'A selected offer is no longer valid. Please review your cart and try again.'
        );
      end if;

      v_line_total := (v_tier ->> 'total_dzd')::integer;
      if v_line_total >= v_product.price_dzd * v_tier_quantity then
        return jsonb_build_object(
          'ok', false, 'code', 'PRICE_CHANGED',
          'message', 'Product offers have changed. Please review your cart and try again.'
        );
      end if;
    end if;

    v_subtotal := v_subtotal + v_line_total;
    v_order_items := v_order_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'unit_price_dzd', v_product.price_dzd,
        'quantity', v_quantity,
        'line_total_dzd', v_line_total,
        'offer_quantity', v_tier_quantity,
        'offer_total_dzd', case when v_tier_quantity is null then null else v_line_total end
      )
    );
  end loop;

  -- Stock check per product (total units across all selected lines).
  if exists (
    select 1
    from (
      select
        (item ->> 'product_id')::uuid as product_id,
        sum((item ->> 'quantity')::integer) as needed
      from jsonb_array_elements(v_order_items) item
      group by 1
    ) needed
    join public.products p on p.id = needed.product_id
    where p.stock_quantity < needed.needed
  ) then
    select p.name, p.stock_quantity into v_product.name, v_product.stock_quantity
    from (
      select
        (item ->> 'product_id')::uuid as product_id,
        sum((item ->> 'quantity')::integer) as needed
      from jsonb_array_elements(v_order_items) item
      group by 1
    ) needed
    join public.products p on p.id = needed.product_id
    where p.stock_quantity < needed.needed
    limit 1;

    return jsonb_build_object(
      'ok', false, 'code', 'INSUFFICIENT_STOCK',
      'message', format('%s only has %s left in stock.', v_product.name, v_product.stock_quantity)
    );
  end if;

  begin
    v_expected_subtotal := (p_payload ->> 'expected_subtotal_dzd')::integer;
  exception when others then
    v_expected_subtotal := null;
  end;

  begin
    v_expected_shipping := (p_payload ->> 'expected_shipping_fee_dzd')::integer;
  exception when others then
    v_expected_shipping := null;
  end;

  if v_expected_subtotal is not null and v_expected_subtotal <> v_subtotal then
    return jsonb_build_object(
      'ok', false, 'code', 'PRICE_CHANGED',
      'message', 'Product prices have changed. Please review your cart and try again.'
    );
  end if;

  if v_expected_shipping is not null and v_expected_shipping <> v_shipping then
    return jsonb_build_object(
      'ok', false, 'code', 'PRICE_CHANGED',
      'message', 'The delivery fee has changed. Please review the total and try again.'
    );
  end if;

  v_total := v_subtotal + v_shipping;

  v_order_number :=
    'ORD-' ||
    to_char(now() at time zone 'Africa/Algiers', 'YYYY') ||
    '-' ||
    lpad(nextval('public.order_number_seq')::text, 4, '0');

  insert into public.orders (
    order_number, idempotency_key, customer_name, customer_phone, customer_email,
    wilaya_code, wilaya_name, commune, delivery_address, delivery_method,
    pickup_point_info, notes, payment_method, subtotal_dzd, shipping_fee_dzd,
    total_dzd, ip_hash
  ) values (
    v_order_number, v_idempotency_key, v_customer_name, v_customer_phone, v_customer_email,
    v_wilaya_code, v_rate.wilaya_name, v_commune, v_address, v_delivery_method,
    v_pickup_info, v_notes, v_payment_method, v_subtotal, v_shipping,
    v_total, v_ip_hash
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, product_id, product_name, unit_price_dzd, quantity, line_total_dzd,
    offer_quantity, offer_total_dzd
  )
  select
    v_order_id,
    (item ->> 'product_id')::uuid,
    item ->> 'product_name',
    (item ->> 'unit_price_dzd')::integer,
    (item ->> 'quantity')::integer,
    (item ->> 'line_total_dzd')::integer,
    case when item -> 'offer_quantity' is null or item -> 'offer_quantity' = 'null'::jsonb then null else (item ->> 'offer_quantity')::integer end,
    case when item -> 'offer_total_dzd' is null or item -> 'offer_total_dzd' = 'null'::jsonb then null else (item ->> 'offer_total_dzd')::integer end
  from jsonb_array_elements(v_order_items) item;

  update public.products p
  set stock_quantity = p.stock_quantity - needed.quantity
  from (
    select
      (item ->> 'product_id')::uuid as product_id,
      sum((item ->> 'quantity')::integer) as quantity
    from jsonb_array_elements(v_order_items) item
    group by 1
  ) needed
  where p.id = needed.product_id;

  return jsonb_build_object('ok', true, 'order', public.order_payload(v_order_id));
end;
$$;

revoke all on function public.create_order(jsonb) from public;
revoke all on function public.create_order(jsonb) from anon;
revoke all on function public.create_order(jsonb) from authenticated;
grant execute on function public.create_order(jsonb) to service_role;
