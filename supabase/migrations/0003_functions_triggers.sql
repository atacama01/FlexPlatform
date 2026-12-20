-- Database functions, triggers, and the trusted order-creation transaction.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();
create trigger shipping_rates_set_updated_at
  before update on public.shipping_rates
  for each row execute function public.set_updated_at();
create trigger store_settings_set_updated_at
  before update on public.store_settings
  for each row execute function public.set_updated_at();
create trigger payment_methods_set_updated_at
  before update on public.payment_methods
  for each row execute function public.set_updated_at();
create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- Every Supabase Auth user gets a profile row. The seller flag is granted
-- separately by the project owner, so a new signup can never become a seller.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public;

-- A cancelled order is final and restores its reserved stock exactly once.
create or replace function public.prevent_cancelled_order_reopen()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'CANCELLED'::public.order_status
     and new.status <> 'CANCELLED'::public.order_status then
    raise exception 'A cancelled order cannot be reopened.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger orders_prevent_cancelled_reopen
  before update of status on public.orders
  for each row execute function public.prevent_cancelled_order_reopen();

create or replace function public.restore_cancelled_order_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'CANCELLED'::public.order_status
     and old.status <> 'CANCELLED'::public.order_status
     and new.stock_restored = false then
    update public.products p
    set stock_quantity = p.stock_quantity + oi.quantity
    from public.order_items oi
    where oi.order_id = new.id
      and p.id = oi.product_id;

    -- Set the flag on the row being written so UPDATE ... RETURNING (used by
    -- the dashboard) reports the restored state immediately.
    new.stock_restored := true;
  end if;
  return new;
end;
$$;

create trigger orders_restore_stock_before_cancel
  before update of status on public.orders
  for each row execute function public.restore_cancelled_order_stock();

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
            'line_total_dzd', oi.line_total_dzd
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

-- Trusted order creation. Executable only by service_role, called by the
-- Cloudflare Pages Function after it has validated the request.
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

  -- Serialise retries with the same idempotency key. This makes a network
  -- retry return the original order instead of creating another one.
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
        'quantity', normalized.quantity
      )
    )
    into v_items
    from (
      select
        (value ->> 'product_id')::uuid as product_id,
        sum((value ->> 'quantity')::integer) as quantity
      from jsonb_array_elements(p_payload -> 'items')
      group by 1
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
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_CUSTOMER',
      'message', 'Enter a valid full name.'
    );
  end if;

  if v_customer_phone !~ '^(0[2-4][0-9]{7}|0[5-7][0-9]{8})$' then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_CUSTOMER',
      'message', 'Enter a valid Algerian phone number.'
    );
  end if;

  if char_length(v_commune) < 2 or char_length(v_commune) > 100 then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_CUSTOMER',
      'message', 'Enter a valid commune.'
    );
  end if;

  if char_length(v_address) < 5 or char_length(v_address) > 300 then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_CUSTOMER',
      'message', 'Enter a detailed delivery address.'
    );
  end if;

  if char_length(coalesce(v_notes, '')) > 1000 then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_CUSTOMER',
      'message', 'Order notes are too long.'
    );
  end if;

  if v_customer_email is not null and char_length(v_customer_email) > 254 then
    return jsonb_build_object(
      'ok', false, 'code', 'INVALID_CUSTOMER',
      'message', 'Enter a valid email address.'
    );
  end if;

  select * into v_rate
  from public.shipping_rates
  where wilaya_code = v_wilaya_code;

  if not found then
    return jsonb_build_object(
      'ok', false, 'code', 'SHIPPING_UNAVAILABLE',
      'message', 'Delivery is not available to the selected wilaya.'
    );
  end if;

  if v_delivery_method = 'HOME'::public.delivery_method then
    if not v_settings.home_delivery_enabled or v_rate.home_fee_dzd is null then
      return jsonb_build_object(
        'ok', false, 'code', 'SHIPPING_UNAVAILABLE',
        'message', 'Home delivery is not available to the selected wilaya.'
      );
    end if;
    v_shipping := v_rate.home_fee_dzd;
    v_pickup_info := null;
  else
    if not v_settings.pickup_point_enabled or v_rate.pickup_fee_dzd is null then
      return jsonb_build_object(
        'ok', false, 'code', 'SHIPPING_UNAVAILABLE',
        'message', 'Pickup delivery is not available to the selected wilaya.'
      );
    end if;
    v_shipping := v_rate.pickup_fee_dzd;
    v_pickup_info := nullif(btrim(coalesce(v_settings.pickup_point_info, '')), '');
  end if;

  if v_payment_method = 'COD'::public.payment_method then
    if not v_settings.cash_on_delivery_enabled then
      return jsonb_build_object(
        'ok', false, 'code', 'PAYMENT_UNAVAILABLE',
        'message', 'Cash on delivery is not currently available.'
      );
    end if;
  else
    if not v_settings.payment_page_enabled
       or not exists (
         select 1 from public.payment_methods where is_enabled = true
       ) then
      return jsonb_build_object(
        'ok', false, 'code', 'PAYMENT_UNAVAILABLE',
        'message', 'Manual payment is not currently available.'
      );
    end if;
  end if;

  -- Lock all referenced products in a deterministic order to avoid deadlocks.
  perform 1
  from public.products p
  where p.id in (
    select (item ->> 'product_id')::uuid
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

    if v_product.stock_quantity < v_quantity then
      return jsonb_build_object(
        'ok', false, 'code', 'INSUFFICIENT_STOCK',
        'message', format(
          '%s only has %s left in stock.',
          v_product.name,
          v_product.stock_quantity
        )
      );
    end if;

    v_line_total := v_product.price_dzd * v_quantity;
    v_subtotal := v_subtotal + v_line_total;
    v_order_items := v_order_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'unit_price_dzd', v_product.price_dzd,
        'quantity', v_quantity,
        'line_total_dzd', v_line_total
      )
    );
  end loop;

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
    order_number,
    idempotency_key,
    customer_name,
    customer_phone,
    customer_email,
    wilaya_code,
    wilaya_name,
    commune,
    delivery_address,
    delivery_method,
    pickup_point_info,
    notes,
    payment_method,
    subtotal_dzd,
    shipping_fee_dzd,
    total_dzd,
    ip_hash
  ) values (
    v_order_number,
    v_idempotency_key,
    v_customer_name,
    v_customer_phone,
    v_customer_email,
    v_wilaya_code,
    v_rate.wilaya_name,
    v_commune,
    v_address,
    v_delivery_method,
    v_pickup_info,
    v_notes,
    v_payment_method,
    v_subtotal,
    v_shipping,
    v_total,
    v_ip_hash
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id,
    product_id,
    product_name,
    unit_price_dzd,
    quantity,
    line_total_dzd
  )
  select
    v_order_id,
    (item ->> 'product_id')::uuid,
    item ->> 'product_name',
    (item ->> 'unit_price_dzd')::integer,
    (item ->> 'quantity')::integer,
    (item ->> 'line_total_dzd')::integer
  from jsonb_array_elements(v_order_items) item;

  update public.products p
  set stock_quantity = p.stock_quantity - (item ->> 'quantity')::integer
  from jsonb_array_elements(v_order_items) item
  where p.id = (item ->> 'product_id')::uuid;

  return jsonb_build_object(
    'ok', true,
    'order', public.order_payload(v_order_id)
  );
end;
$$;

revoke all on function public.create_order(jsonb) from public;
revoke all on function public.create_order(jsonb) from anon;
revoke all on function public.create_order(jsonb) from authenticated;
grant execute on function public.create_order(jsonb) to service_role;

-- Public checkout flags without exposing the payment method records.
create or replace function public.get_checkout_flags()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'cod_enabled', s.cash_on_delivery_enabled,
    'payment_page_enabled', s.payment_page_enabled,
    'manual_payment_available',
      s.payment_page_enabled
      and exists (
        select 1 from public.payment_methods pm where pm.is_enabled = true
      )
  )
  from public.store_settings s
  where s.id = 1;
$$;

revoke all on function public.get_checkout_flags() from public;
grant execute on function public.get_checkout_flags() to anon, authenticated;

-- Sanitised public payment page. Returns no data for disabled or unknown
-- slugs, and never exposes records that the seller has not enabled.
create or replace function public.get_public_payment_page(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'store', jsonb_build_object(
      'name', s.store_name,
      'description', s.store_description,
      'logo_url', s.logo_url,
      'contact_phone', s.contact_phone,
      'contact_email', s.contact_email
    ),
    'methods', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'label', pm.label,
            'holder_name', pm.holder_name,
            'bank_name', pm.bank_name,
            'account_number', pm.account_number,
            'instructions', pm.instructions
          )
          order by pm.created_at, pm.id
        )
        from public.payment_methods pm
        where pm.is_enabled = true
      ),
      '[]'::jsonb
    )
  )
  from public.store_settings s
  where s.id = 1
    and s.payment_page_enabled = true
    and s.payment_slug = p_slug;
$$;

revoke all on function public.get_public_payment_page(text) from public;
grant execute on function public.get_public_payment_page(text) to anon, authenticated;

create or replace function public.regenerate_payment_slug()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
begin
  if not public.is_seller() then
    raise exception 'Not authorised.' using errcode = '42501';
  end if;

  update public.store_settings
  set payment_slug = encode(extensions.gen_random_bytes(16), 'hex')
  where id = 1
  returning payment_slug into v_slug;

  return v_slug;
end;
$$;

revoke all on function public.regenerate_payment_slug() from public;
grant execute on function public.regenerate_payment_slug() to authenticated;

-- Trigger helpers should not be callable directly.
revoke all on function public.set_updated_at() from public;
revoke all on function public.prevent_cancelled_order_reopen() from public;
revoke all on function public.restore_cancelled_order_stock() from public;
