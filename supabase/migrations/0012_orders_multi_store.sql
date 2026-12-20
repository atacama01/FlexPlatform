-- Store-aware order creation. Replaces the single-tenant create_order from 0010.

create or replace function public.order_payload(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id,
    'store_id', o.store_id,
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
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', oi.product_name,
        'unit_price_dzd', oi.unit_price_dzd,
        'quantity', oi.quantity,
        'line_total_dzd', oi.line_total_dzd,
        'offer_quantity', oi.offer_quantity,
        'offer_total_dzd', oi.offer_total_dzd
      ) order by oi.created_at, oi.id)
      from public.order_items oi where oi.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o where o.id = p_order_id;
$$;

revoke all on function public.order_payload(uuid) from public;

create or replace function public.create_order(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store public.stores%rowtype;
  v_settings public.store_settings%rowtype;
  v_product public.products%rowtype;
  v_rate public.shipping_rates%rowtype;
  v_idempotency_key uuid;
  v_store_id uuid;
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
  v_month_orders integer;
  v_pickup_info text;
begin
  begin
    v_idempotency_key := (p_payload ->> 'idempotency_key')::uuid;
    v_store_id := (p_payload ->> 'store_id')::uuid;
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST', 'message', 'The order request was invalid.');
  end;

  if v_store_id is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST', 'message', 'The store could not be determined.');
  end if;

  perform pg_advisory_xact_lock(hashtext(v_idempotency_key::text));
  -- Serialise the monthly plan check for this store so concurrent checkouts
  -- cannot both slip past the limit.
  perform pg_advisory_xact_lock(hashtext(
    v_store_id::text || to_char(now() at time zone 'Africa/Algiers', 'YYYY-MM')
  ));

  select id into v_existing_id from public.orders where idempotency_key = v_idempotency_key;
  if v_existing_id is not null then
    return jsonb_build_object('ok', true, 'order', public.order_payload(v_existing_id));
  end if;

  select * into v_store from public.stores where id = v_store_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'STORE_NOT_READY', 'message', 'The store was not found.');
  end if;
  if v_store.status <> 'active' then
    return jsonb_build_object('ok', false, 'code', 'STORE_SUSPENDED', 'message', 'This store is currently unavailable. Please try again later.');
  end if;

  if exists (select 1 from public.platform_state where id = true and paused) then
    return jsonb_build_object(
      'ok', false, 'code', 'PLATFORM_PAUSED',
      'message', (select paused_message from public.platform_state where id = true)
    );
  end if;

  select count(*) into v_month_orders
  from public.orders
  where store_id = v_store_id
    and created_at >= (date_trunc('month', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers');
  if v_month_orders >= v_store.max_orders_per_month then
    return jsonb_build_object(
      'ok', false, 'code', 'STORE_LIMIT_REACHED',
      'message', 'This store has reached its monthly order limit. Please contact the store directly.'
    );
  end if;

  select * into v_settings from public.store_settings where store_id = v_store_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'STORE_NOT_READY', 'message', 'The store is not configured yet.');
  end if;
  if not v_settings.is_open then
    return jsonb_build_object('ok', false, 'code', 'STORE_CLOSED', 'message', 'The store is temporarily closed. Please try again later.');
  end if;

  if v_ip_hash is not null then
    select count(*) into v_recent_orders from public.orders
    where ip_hash = v_ip_hash and created_at > now() - interval '15 minutes';
    if v_recent_orders >= 10 then
      return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'message', 'Too many orders were submitted recently. Please wait a few minutes and try again.');
    end if;
  end if;

  if jsonb_typeof(p_payload -> 'items') <> 'array' or jsonb_array_length(p_payload -> 'items') = 0 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_ITEMS', 'message', 'Your cart is empty.');
  end if;
  if jsonb_array_length(p_payload -> 'items') > 20 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_ITEMS', 'message', 'An order can contain at most 20 different products.');
  end if;

  begin
    select jsonb_agg(jsonb_build_object(
      'product_id', normalized.product_id,
      'quantity', normalized.quantity,
      'tier_quantity', normalized.tier_quantity
    )) into v_items
    from (
      select
        (value ->> 'product_id')::uuid as product_id,
        sum((value ->> 'quantity')::integer) as quantity,
        case when coalesce(nullif(btrim(value ->> 'tier_quantity'), ''), '1') = '1' then null
             else (value ->> 'tier_quantity')::integer end as tier_quantity
      from jsonb_array_elements(p_payload -> 'items')
      group by 1, 3
    ) normalized;
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'INVALID_ITEMS', 'message', 'One or more cart items were invalid.');
  end;

  if v_items is null or exists (
    select 1 from jsonb_array_elements(v_items) item
    where (item ->> 'quantity')::integer < 1 or (item ->> 'quantity')::integer > 99
      or (item -> 'tier_quantity' is not null and item -> 'tier_quantity' <> 'null'::jsonb
          and ((item ->> 'tier_quantity')::integer < 2 or (item ->> 'tier_quantity')::integer > 99))
  ) then
    return jsonb_build_object('ok', false, 'code', 'INVALID_ITEMS', 'message', 'One or more item quantities were invalid.');
  end if;

  begin
    v_wilaya_code := (p_payload ->> 'wilaya_code')::integer;
    v_delivery_method := (p_payload ->> 'delivery_method')::public.delivery_method;
    v_payment_method := (p_payload ->> 'payment_method')::public.payment_method;
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST', 'message', 'The delivery or payment selection was invalid.');
  end;

  if char_length(v_customer_name) < 2 or char_length(v_customer_name) > 120
     or v_customer_phone !~ '^(0[2-4][0-9]{7}|0[5-7][0-9]{8})$'
     or char_length(v_commune) < 2 or char_length(v_commune) > 100
     or char_length(v_address) < 5 or char_length(v_address) > 300
     or char_length(coalesce(v_notes, '')) > 1000
     or (v_customer_email is not null and char_length(v_customer_email) > 254) then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CUSTOMER', 'message', 'Please review the customer details.');
  end if;

  select * into v_rate from public.shipping_rates
  where store_id = v_store_id and wilaya_code = v_wilaya_code;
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
    if not v_settings.payment_page_enabled or not exists (
      select 1 from public.payment_methods where store_id = v_store_id and is_enabled = true
    ) then
      return jsonb_build_object('ok', false, 'code', 'PAYMENT_UNAVAILABLE', 'message', 'Manual payment is not currently available.');
    end if;
  end if;

  perform 1 from public.products p
  where p.store_id = v_store_id and p.id in (
    select distinct (item ->> 'product_id')::uuid from jsonb_array_elements(v_items) item
  ) order by p.id for update;

  for v_item in select * from jsonb_array_elements(v_items) loop
    select * into v_product from public.products
    where id = (v_item ->> 'product_id')::uuid and store_id = v_store_id;
    if not found or not v_product.is_active then
      return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE', 'message', 'One or more products are no longer available. Please review your cart.');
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
      select value into v_tier from jsonb_array_elements(coalesce(v_product.price_tiers, '[]'::jsonb)) value
      where (value ->> 'quantity')::integer = v_tier_quantity limit 1;
      if v_tier is null or v_quantity <> v_tier_quantity then
        return jsonb_build_object('ok', false, 'code', 'PRICE_CHANGED', 'message', 'A selected offer is no longer valid. Please review your cart and try again.');
      end if;
      v_line_total := (v_tier ->> 'total_dzd')::integer;
      if v_line_total >= v_product.price_dzd * v_tier_quantity then
        return jsonb_build_object('ok', false, 'code', 'PRICE_CHANGED', 'message', 'Product offers have changed. Please review your cart and try again.');
      end if;
    end if;

    v_subtotal := v_subtotal + v_line_total;
    v_order_items := v_order_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id, 'product_name', v_product.name,
      'unit_price_dzd', v_product.price_dzd, 'quantity', v_quantity,
      'line_total_dzd', v_line_total, 'offer_quantity', v_tier_quantity,
      'offer_total_dzd', case when v_tier_quantity is null then null else v_line_total end
    ));
  end loop;

  if exists (
    select 1 from (
      select (item ->> 'product_id')::uuid as product_id, sum((item ->> 'quantity')::integer) as needed
      from jsonb_array_elements(v_order_items) item group by 1
    ) needed join public.products p on p.id = needed.product_id
    where p.store_id = v_store_id and p.stock_quantity < needed.needed
  ) then
    select p.name, p.stock_quantity into v_product.name, v_product.stock_quantity
    from (
      select (item ->> 'product_id')::uuid as product_id, sum((item ->> 'quantity')::integer) as needed
      from jsonb_array_elements(v_order_items) item group by 1
    ) needed join public.products p on p.id = needed.product_id
    where p.store_id = v_store_id and p.stock_quantity < needed.needed limit 1;
    return jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_STOCK',
      'message', format('%s only has %s left in stock.', v_product.name, v_product.stock_quantity));
  end if;

  begin v_expected_subtotal := (p_payload ->> 'expected_subtotal_dzd')::integer; exception when others then v_expected_subtotal := null; end;
  begin v_expected_shipping := (p_payload ->> 'expected_shipping_fee_dzd')::integer; exception when others then v_expected_shipping := null; end;
  if v_expected_subtotal is not null and v_expected_subtotal <> v_subtotal then
    return jsonb_build_object('ok', false, 'code', 'PRICE_CHANGED', 'message', 'Product prices have changed. Please review your cart and try again.');
  end if;
  if v_expected_shipping is not null and v_expected_shipping <> v_shipping then
    return jsonb_build_object('ok', false, 'code', 'PRICE_CHANGED', 'message', 'The delivery fee has changed. Please review the total and try again.');
  end if;

  v_total := v_subtotal + v_shipping;
  v_order_number := 'ORD-' || to_char(now() at time zone 'Africa/Algiers', 'YYYY') || '-' || lpad(nextval('public.order_number_seq')::text, 4, '0');

  insert into public.orders (
    store_id, order_number, idempotency_key, customer_name, customer_phone, customer_email,
    wilaya_code, wilaya_name, commune, delivery_address, delivery_method,
    pickup_point_info, notes, payment_method, subtotal_dzd, shipping_fee_dzd,
    total_dzd, ip_hash
  ) values (
    v_store_id, v_order_number, v_idempotency_key, v_customer_name, v_customer_phone, v_customer_email,
    v_wilaya_code, v_rate.wilaya_name, v_commune, v_address, v_delivery_method,
    v_pickup_info, v_notes, v_payment_method, v_subtotal, v_shipping, v_total, v_ip_hash
  ) returning id into v_order_id;

  insert into public.order_items (
    store_id, order_id, product_id, product_name, unit_price_dzd, quantity, line_total_dzd,
    offer_quantity, offer_total_dzd
  )
  select v_store_id, v_order_id, (item ->> 'product_id')::uuid, item ->> 'product_name',
    (item ->> 'unit_price_dzd')::integer, (item ->> 'quantity')::integer,
    (item ->> 'line_total_dzd')::integer,
    case when item -> 'offer_quantity' is null or item -> 'offer_quantity' = 'null'::jsonb then null else (item ->> 'offer_quantity')::integer end,
    case when item -> 'offer_total_dzd' is null or item -> 'offer_total_dzd' = 'null'::jsonb then null else (item ->> 'offer_total_dzd')::integer end
  from jsonb_array_elements(v_order_items) item;

  update public.products p set stock_quantity = p.stock_quantity - needed.quantity
  from (
    select (item ->> 'product_id')::uuid as product_id, sum((item ->> 'quantity')::integer) as quantity
    from jsonb_array_elements(v_order_items) item group by 1
  ) needed
  where p.store_id = v_store_id and p.id = needed.product_id;

  return jsonb_build_object(
    'ok', true,
    'order', public.order_payload(v_order_id),
    'store', jsonb_build_object(
      'id', v_store.id, 'slug', v_store.slug, 'name', v_store.name,
      'contact_email', v_settings.contact_email,
      'customer_emails_enabled', v_store.customer_emails_enabled
    )
  );
end;
$$;

revoke all on function public.create_order(jsonb) from public;
revoke all on function public.create_order(jsonb) from anon;
revoke all on function public.create_order(jsonb) from authenticated;
grant execute on function public.create_order(jsonb) to service_role;
