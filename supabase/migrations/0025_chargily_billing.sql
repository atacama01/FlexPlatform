-- Chargily Pay v2 billing database foundation for seller subscriptions.
--
-- Business prices are whole Algerian dinars: Starter 1000 DA/month, Pro 1900
-- DA/month. The Chargily API integer amount unit (whole DA vs centimes) is
-- intentionally UNRESOLVED here: no conversion factor exists in SQL and
-- chargily_amount_unit has no default. The server must pass an explicitly
-- verified unit together with the exact integer it sent to Chargily, and
-- activation compares against that stored integer verbatim.
--
-- Rule D (proposed, not yet finally approved) is isolated in
-- public.billing_rule_d_decide(...). Both begin_store_checkout and
-- activate_store_subscription call that single function while holding a
-- FOR UPDATE lock on the store row, so switching rules can be changed before
-- production by replacing only that function in a new migration.
--
-- This migration does NOT change effective-plan gating, storefront behavior,
-- COD orders, historical MANUAL orders, or current plan limits.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'billing_payment_status') then
    create type public.billing_payment_status as enum (
      'creating',
      'reconciliation_required',
      'creation_failed',
      'pending',
      'processing',
      'paid',
      'failed',
      'canceled',
      'expired'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'billing_fulfillment_status') then
    create type public.billing_fulfillment_status as enum (
      'none',
      'applied',
      'held_for_review'
    );
  end if;
end;
$$;

-- Expiry fields on stores. NULL dates on a paid plan represent an unlimited
-- manual/admin grant. Free stores never carry plan dates.
alter table public.stores
  add column if not exists plan_started_at timestamptz,
  add column if not exists plan_expires_at timestamptz;

alter table public.stores drop constraint if exists stores_plan_dates_check;
alter table public.stores add constraint stores_plan_dates_check check (
  (plan = 'free' and plan_started_at is null and plan_expires_at is null)
  or (
    plan in ('starter', 'pro')
    and (
      (plan_started_at is null and plan_expires_at is null)
      or (
        plan_started_at is not null
        and plan_expires_at is not null
        and plan_expires_at > plan_started_at
      )
    )
  )
);

-- One row per checkout attempt and payment history entry.
create table public.store_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete restrict,
  initiated_by uuid null references auth.users (id) on delete set null,
  plan public.store_plan not null,
  amount_dzd integer not null,
  currency text not null default 'dzd',
  -- Exact integer sent to / returned by Chargily. No conversion is performed.
  chargily_amount integer not null,
  chargily_amount_unit text not null,
  chargily_livemode boolean not null,
  chargily_checkout_id text unique,
  chargily_checkout_url text,
  status public.billing_payment_status not null default 'creating',
  fulfillment_status public.billing_fulfillment_status not null default 'none',
  payment_method text null,
  period_start timestamptz null,
  period_end timestamptz null,
  no_credit_ack boolean not null default false,
  no_credit_ack_at timestamptz null,
  metadata jsonb not null default '{}'::jsonb,
  last_event text null,
  last_error text null,
  fees_on_merchant integer null,
  fees_on_customer integer null,
  reconcile_attempts integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz null,
  creation_failed_at timestamptz null,
  failed_at timestamptz null,
  canceled_at timestamptz null,
  expired_at timestamptz null,
  last_reconciled_at timestamptz null,
  constraint store_payments_plan_check check (plan in ('starter', 'pro')),
  constraint store_payments_amount_dzd_check check (
    (plan = 'starter' and amount_dzd = 1000)
    or (plan = 'pro' and amount_dzd = 1900)
  ),
  constraint store_payments_currency_check check (currency = 'dzd'),
  constraint store_payments_chargily_amount_check check (chargily_amount > 0),
  -- No default: the unit must come from an explicitly verified server setting.
  constraint store_payments_chargily_amount_unit_check
    check (chargily_amount_unit in ('whole_dzd', 'centimes')),
  constraint store_payments_checkout_id_format
    check (chargily_checkout_id is null or (
      char_length(btrim(chargily_checkout_id)) between 1 and 255
      and chargily_checkout_id = btrim(chargily_checkout_id)
    )),
  constraint store_payments_checkout_url_format
    check (chargily_checkout_url is null or (
      char_length(chargily_checkout_url) between 1 and 2048
      and (chargily_checkout_url like 'https://%' or chargily_checkout_url like 'http://%')
    )),
  constraint store_payments_period_check check (
    (period_start is null and period_end is null)
    or (period_start is not null and period_end is not null and period_end > period_start)
  ),
  constraint store_payments_paid_check check (
    status <> 'paid' or (chargily_checkout_id is not null and paid_at is not null)
  ),
  constraint store_payments_fulfillment_check check (
    fulfillment_status <> 'applied'
    or (status = 'paid' and period_start is not null and period_end is not null)
  ),
  constraint store_payments_ack_check check (
    not no_credit_ack or no_credit_ack_at is not null
  ),
  constraint store_payments_reconcile_attempts_check check (reconcile_attempts >= 0),
  constraint store_payments_audit_length_check check (
    (last_event is null or char_length(last_event) <= 500)
    and (last_error is null or char_length(last_error) <= 1000)
  )
);

create trigger store_payments_set_updated_at
  before update on public.store_payments
  for each row execute function public.set_updated_at();

-- At most one blocking payment per store. Blocking includes uncertain creation
-- results and paid rows held for manual review, so a seller can never open a
-- second checkout while an earlier one may still become paid.
create unique index store_payments_one_blocking_per_store_idx
  on public.store_payments (store_id)
  where status in ('creating', 'reconciliation_required', 'pending', 'processing')
     or fulfillment_status = 'held_for_review';

create index store_payments_store_created_idx
  on public.store_payments (store_id, created_at desc);

create index store_payments_reconcile_idx
  on public.store_payments (status, last_reconciled_at, created_at)
  where status in ('creating', 'reconciliation_required', 'pending', 'processing')
     or fulfillment_status = 'held_for_review';

create index store_payments_initiated_by_idx
  on public.store_payments (initiated_by)
  where initiated_by is not null;

-- Durable, service-role-only anomaly queue for unknown checkout IDs,
-- validation mismatches, stuck reconciliations and paid-but-held races.
create table public.billing_anomalies (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  reason text not null,
  store_id uuid null references public.stores (id) on delete set null,
  payment_id uuid null references public.store_payments (id) on delete set null,
  checkout_id text null,
  event_type text null,
  details jsonb not null default '{}'::jsonb,
  resolved_at timestamptz null,
  resolved_by uuid null references auth.users (id) on delete set null,
  resolution_note text null,
  created_at timestamptz not null default now(),
  constraint billing_anomalies_source_check check (
    source in ('webhook', 'verify', 'sweep', 'checkout', 'system')
  ),
  constraint billing_anomalies_reason_check check (
    char_length(btrim(reason)) between 1 and 200
  ),
  constraint billing_anomalies_length_check check (
    (checkout_id is null or char_length(checkout_id) <= 255)
    and (event_type is null or char_length(event_type) <= 120)
    and (resolution_note is null or char_length(resolution_note) <= 1000)
  )
);

create index billing_anomalies_created_idx on public.billing_anomalies (created_at desc);
create index billing_anomalies_store_created_idx
  on public.billing_anomalies (store_id, created_at desc)
  where store_id is not null;
create index billing_anomalies_checkout_idx
  on public.billing_anomalies (checkout_id)
  where checkout_id is not null;

-- RLS and least-privilege grants.
alter table public.store_payments enable row level security;
alter table public.billing_anomalies enable row level security;

revoke all on public.store_payments from public, anon, authenticated;
revoke all on public.billing_anomalies from public, anon, authenticated;

-- Safe seller-readable history columns only. Internal checkout IDs, raw
-- metadata, errors, reconciliation state, fees and live/test mode stay private.
grant select (
  id,
  store_id,
  plan,
  amount_dzd,
  currency,
  status,
  fulfillment_status,
  payment_method,
  created_at,
  paid_at,
  period_start,
  period_end,
  chargily_checkout_url
) on public.store_payments to authenticated;

grant all on public.store_payments to service_role;
grant all on public.billing_anomalies to service_role;

drop policy if exists "Sellers read own payment history" on public.store_payments;
create policy "Sellers read own payment history" on public.store_payments
  for select to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.stores s
      where s.id = store_id and s.owner_user_id = (select auth.uid())
    )
  );

-- No policies for anon/authenticated on billing_anomalies: fully inaccessible.

-- ---------------------------------------------------------------------------
-- Narrowly scoped helper functions (service_role EXECUTE only).
-- Every SECURITY DEFINER / helper pins search_path = '' and revokes PUBLIC EXECUTE.
-- ---------------------------------------------------------------------------

create or replace function public.billing_plan_amount_dzd(p_plan public.store_plan)
returns integer language sql immutable set search_path = '' as $$
  select case p_plan
    when 'starter' then 1000
    when 'pro' then 1900
    else null
  end;
$$;

create or replace function public.billing_plan_limits(p_plan public.store_plan)
returns jsonb language sql immutable set search_path = '' as $$
  select case p_plan
    when 'free' then jsonb_build_object(
      'max_products', 10, 'max_orders_per_month', 30,
      'max_images', 20, 'max_categories', 5, 'customer_emails_enabled', false
    )
    when 'starter' then jsonb_build_object(
      'max_products', 20, 'max_orders_per_month', 100,
      'max_images', 40, 'max_categories', 10, 'customer_emails_enabled', false
    )
    when 'pro' then jsonb_build_object(
      'max_products', 60, 'max_orders_per_month', 400,
      'max_images', 120, 'max_categories', 30, 'customer_emails_enabled', true
    )
    else null
  end;
$$;

-- Isolated Rule D decision (proposed, pending approval).
-- Returns {"allowed": bool, "code": text, "period_start": timestamptz,
--          "period_end": timestamptz}.
-- To change switching behavior before production, replace ONLY this function
-- in a new migration; callers interpret code and never bypass its decision.
create or replace function public.billing_rule_d_decide(
  p_current_plan public.store_plan,
  p_plan_started_at timestamptz,
  p_plan_expires_at timestamptz,
  p_target_plan public.store_plan,
  p_no_credit_ack boolean,
  p_now timestamptz
)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_expired boolean;
  v_effective public.store_plan;
begin
  if p_now is null or p_target_plan is null or p_target_plan not in ('starter', 'pro') then
    return jsonb_build_object('allowed', false, 'code', 'BILLING_INVALID_PLAN');
  end if;

  v_expired := p_plan_expires_at is not null and p_plan_expires_at <= p_now;
  v_effective := case when v_expired then 'free'::public.store_plan else p_current_plan end;

  if v_effective = p_target_plan then
    if p_plan_expires_at is not null and p_plan_started_at is not null then
      return jsonb_build_object(
        'allowed', true,
        'code', 'RENEWAL',
        'period_start', p_plan_expires_at,
        'period_end', p_plan_expires_at + interval '1 month'
      );
    end if;
    -- Already on this paid plan as an unlimited manual/admin grant.
    return jsonb_build_object('allowed', false, 'code', 'BILLING_MANUAL_PLAN');
  end if;

  if v_effective = 'free' then
    return jsonb_build_object(
      'allowed', true,
      'code', 'FRESH_PURCHASE',
      'period_start', p_now,
      'period_end', p_now + interval '1 month'
    );
  end if;

  if v_effective = 'starter' and p_target_plan = 'pro' then
    if coalesce(p_no_credit_ack, false) is not true then
      return jsonb_build_object('allowed', false, 'code', 'BILLING_ACK_REQUIRED');
    end if;
    return jsonb_build_object(
      'allowed', true,
      'code', 'UPGRADE_NO_CREDIT',
      'period_start', p_now,
      'period_end', p_now + interval '1 month'
    );
  end if;

  if v_effective = 'pro' and p_target_plan = 'starter' then
    return jsonb_build_object('allowed', false, 'code', 'BILLING_DOWNGRADE_BLOCKED');
  end if;

  return jsonb_build_object('allowed', false, 'code', 'BILLING_RULE_CONFLICT');
end;
$$;

-- Recursive sanitizer for metadata/anomaly details: strips secret-like keys
-- and caps string values. Secrets must never be passed in, but this provides
-- defense in depth for stored audit payloads.
create or replace function public.billing_sanitize_json(p_value jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p_value) = 'object' then (
      select coalesce(jsonb_object_agg(e.key, public.billing_sanitize_json(e.value)), '{}'::jsonb)
      from jsonb_each(p_value) as e(key, value)
      where lower(e.key) !~ '(secret|password|token|signature|api[_-]?key|authorization|cookie)'
    )
    when jsonb_typeof(p_value) = 'array' then (
      select coalesce(jsonb_agg(public.billing_sanitize_json(e.value)), '[]'::jsonb)
      from jsonb_array_elements(p_value) as e(value)
    )
    when jsonb_typeof(p_value) = 'string' then to_jsonb(left(p_value #>> '{}', 1000))
    else p_value
  end;
$$;

create or replace function public.record_billing_anomaly(
  p_source text,
  p_reason text,
  p_store_id uuid default null,
  p_payment_id uuid default null,
  p_checkout_id text default null,
  p_event_type text default null,
  p_details jsonb default '{}'::jsonb
)
returns public.billing_anomalies
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.billing_anomalies;
begin
  if p_source is null or p_source not in ('webhook', 'verify', 'sweep', 'checkout', 'system') then
    raise exception 'BILLING_INVALID_ARGUMENT: invalid anomaly source.' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 200 then
    raise exception 'BILLING_INVALID_ARGUMENT: invalid anomaly reason.' using errcode = '22023';
  end if;

  insert into public.billing_anomalies (
    source, reason, store_id, payment_id, checkout_id, event_type, details
  ) values (
    p_source,
    btrim(p_reason),
    p_store_id,
    p_payment_id,
    nullif(left(btrim(coalesce(p_checkout_id, '')), 255), ''),
    nullif(left(btrim(coalesce(p_event_type, '')), 120), ''),
    coalesce(public.billing_sanitize_json(p_details), '{}'::jsonb)
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Authoritative billing RPCs (service_role EXECUTE only).
-- Lock order is always: public.stores FOR UPDATE, then public.store_payments
-- FOR UPDATE. This prevents deadlocks between begin/attach/apply/activate.
-- None of these functions can be invoked by anon/authenticated clients.
-- ---------------------------------------------------------------------------

create or replace function public.begin_store_checkout(
  p_store_id uuid,
  p_plan public.store_plan,
  p_chargily_amount integer,
  p_chargily_amount_unit text,
  p_livemode boolean,
  p_metadata jsonb default '{}'::jsonb,
  p_no_credit_ack boolean default false,
  p_initiated_by uuid default null,
  p_now timestamptz default now()
)
returns public.store_payments
language plpgsql security definer set search_path = '' as $$
declare
  v_store public.stores%rowtype;
  v_existing public.store_payments%rowtype;
  v_created public.store_payments%rowtype;
  v_amount_dzd integer;
  v_decision jsonb;
  v_payment_id uuid;
begin
  if p_store_id is null or p_plan is null or p_plan not in ('starter', 'pro')
     or p_chargily_amount is null or p_chargily_amount <= 0
     or p_chargily_amount_unit is null
     or p_chargily_amount_unit not in ('whole_dzd', 'centimes')
     or p_livemode is null
     or p_now is null
     or (p_metadata is not null and jsonb_typeof(p_metadata) <> 'object') then
    raise exception 'BILLING_INVALID_ARGUMENT: invalid checkout intent.' using errcode = '22023';
  end if;

  v_amount_dzd := public.billing_plan_amount_dzd(p_plan);

  -- Lock the store first to serialize checkout begins and activations.
  select * into v_store from public.stores where id = p_store_id for update;
  if not found then
    raise exception 'BILLING_STORE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_store.status <> 'active' then
    raise exception 'BILLING_STORE_SUSPENDED' using errcode = '42501';
  end if;
  if p_initiated_by is not null and v_store.owner_user_id is distinct from p_initiated_by then
    raise exception 'BILLING_OWNER_MISMATCH: initiator does not own the store.' using errcode = '42501';
  end if;

  v_decision := public.billing_rule_d_decide(
    v_store.plan, v_store.plan_started_at, v_store.plan_expires_at,
    p_plan, coalesce(p_no_credit_ack, false), p_now
  );
  if (v_decision ->> 'allowed')::boolean is not true then
    raise exception '%', v_decision ->> 'code' using errcode = '22023';
  end if;

  -- Concurrent same-plan attempts reuse the existing blocking intent.
  -- Conflicting attempts receive an explicit conflict instead of a second row.
  select * into v_existing
  from public.store_payments
  where store_id = p_store_id
    and (
      status in ('creating', 'reconciliation_required', 'pending', 'processing')
      or fulfillment_status = 'held_for_review'
    )
  order by created_at desc, id desc
  limit 1;

  if found then
    if v_existing.plan = p_plan
       and v_existing.chargily_amount = p_chargily_amount
       and v_existing.chargily_amount_unit = p_chargily_amount_unit
       and v_existing.chargily_livemode = p_livemode then
      return v_existing;
    end if;
    raise exception 'BILLING_OPEN_PAYMENT: another checkout is already open for this store.'
      using errcode = '23505';
  end if;

  v_payment_id := gen_random_uuid();
  insert into public.store_payments (
    id, store_id, initiated_by, plan, amount_dzd, currency,
    chargily_amount, chargily_amount_unit, chargily_livemode,
    status, fulfillment_status, period_start, period_end,
    no_credit_ack, no_credit_ack_at, metadata
  ) values (
    v_payment_id, p_store_id, p_initiated_by, p_plan, v_amount_dzd, 'dzd',
    p_chargily_amount, p_chargily_amount_unit, p_livemode,
    'creating', 'none',
    (v_decision ->> 'period_start')::timestamptz,
    (v_decision ->> 'period_end')::timestamptz,
    coalesce(p_no_credit_ack, false),
    case when coalesce(p_no_credit_ack, false) then p_now else null end,
    coalesce(public.billing_sanitize_json(p_metadata), '{}'::jsonb)
      || jsonb_build_object('payment_id', v_payment_id)
  )
  returning * into v_created;

  return v_created;
end;
$$;

-- Attach a verified Chargily checkout to an existing intent. Called only after
-- the server has retrieved authoritative checkout data; the DB enforces exact
-- amount/unit/mode equality and forbids attaching 'paid' directly.
create or replace function public.attach_store_checkout(
  p_payment_id uuid,
  p_checkout_id text,
  p_checkout_url text,
  p_chargily_amount integer,
  p_chargily_amount_unit text,
  p_livemode boolean,
  p_status public.billing_payment_status default 'pending',
  p_metadata jsonb default null,
  p_fees_on_merchant integer default null,
  p_fees_on_customer integer default null
)
returns public.store_payments
language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_payment public.store_payments%rowtype;
  v_checkout_id text;
begin
  if p_payment_id is null
     or p_checkout_id is null or char_length(btrim(p_checkout_id)) not between 1 and 255
     or p_checkout_url is null or char_length(p_checkout_url) not between 1 and 2048
     or (p_checkout_url not like 'https://%' and p_checkout_url not like 'http://%')
     or p_chargily_amount is null or p_chargily_amount <= 0
     or p_chargily_amount_unit is null
     or p_chargily_amount_unit not in ('whole_dzd', 'centimes')
     or p_livemode is null
     or p_status not in ('pending', 'processing')
     or (p_metadata is not null and jsonb_typeof(p_metadata) <> 'object')
     or (p_fees_on_merchant is not null and p_fees_on_merchant < 0)
     or (p_fees_on_customer is not null and p_fees_on_customer < 0) then
    raise exception 'BILLING_INVALID_ARGUMENT: invalid checkout attachment.' using errcode = '22023';
  end if;

  v_checkout_id := btrim(p_checkout_id);

  -- Consistent lock order: store, then payment.
  select store_id into v_store_id from public.store_payments where id = p_payment_id;
  if not found then
    raise exception 'BILLING_PAYMENT_NOT_FOUND' using errcode = 'P0002';
  end if;
  perform 1 from public.stores where id = v_store_id for update;

  select * into v_payment
  from public.store_payments
  where id = p_payment_id and store_id = v_store_id
  for update;

  if v_payment.status not in ('creating', 'reconciliation_required')
     or v_payment.fulfillment_status <> 'none' then
    raise exception 'BILLING_STATE_CONFLICT: checkout cannot be attached in this state.'
      using errcode = '22023';
  end if;
  if v_payment.chargily_checkout_id is not null
     and v_payment.chargily_checkout_id <> v_checkout_id then
    raise exception 'BILLING_CHECKOUT_MISMATCH' using errcode = '22023';
  end if;
  if v_payment.chargily_amount <> p_chargily_amount
     or v_payment.chargily_amount_unit <> p_chargily_amount_unit
     or v_payment.chargily_livemode <> p_livemode then
    raise exception 'BILLING_VERIFICATION_MISMATCH: amount, unit or mode differs from the intent.'
      using errcode = '22023';
  end if;
  if p_metadata is not null and p_metadata ? 'payment_id'
     and p_metadata ->> 'payment_id' <> v_payment.id::text then
    raise exception 'BILLING_METADATA_MISMATCH' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.store_payments
    where chargily_checkout_id = v_checkout_id and id <> p_payment_id
  ) then
    raise exception 'BILLING_DUPLICATE_CHECKOUT' using errcode = '23505';
  end if;

  update public.store_payments
  set chargily_checkout_id = v_checkout_id,
      chargily_checkout_url = p_checkout_url,
      status = p_status,
      metadata = case
        when p_metadata is null then metadata
        else public.billing_sanitize_json(p_metadata) || jsonb_build_object('payment_id', v_payment.id)
      end,
      fees_on_merchant = coalesce(p_fees_on_merchant, fees_on_merchant),
      fees_on_customer = coalesce(p_fees_on_customer, fees_on_customer),
      last_event = p_status::text,
      last_error = null,
      last_reconciled_at = now(),
      updated_at = now()
  where id = p_payment_id
  returning * into v_payment;

  return v_payment;
end;
$$;

-- Apply an authoritative non-paid state idempotently. Never marks a payment
-- failed/canceled/expired on timeout alone: the caller must pass an
-- authoritative state retrieved from Chargily after the expire flow.
create or replace function public.apply_store_payment_state(
  p_payment_id uuid,
  p_status public.billing_payment_status,
  p_chargily_checkout_id text default null,
  p_last_event text default null,
  p_last_error text default null,
  p_reconcile boolean default false
)
returns public.store_payments
language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_payment public.store_payments%rowtype;
  v_checkout_id text;
begin
  if p_payment_id is null
     or p_status is null
     or p_status not in (
       'reconciliation_required', 'creation_failed', 'pending',
       'processing', 'failed', 'canceled', 'expired'
     ) then
    raise exception 'BILLING_INVALID_ARGUMENT: invalid payment state.'
      using errcode = '22023';
  end if;

  v_checkout_id := nullif(left(btrim(coalesce(p_chargily_checkout_id, '')), 255), '');

  -- Consistent lock order: store, then payment.
  select store_id into v_store_id from public.store_payments where id = p_payment_id;
  if not found then
    raise exception 'BILLING_PAYMENT_NOT_FOUND' using errcode = 'P0002';
  end if;
  perform 1 from public.stores where id = v_store_id for update;

  select * into v_payment
  from public.store_payments
  where id = p_payment_id and store_id = v_store_id
  for update;

  if v_checkout_id is not null
     and v_payment.chargily_checkout_id is not null
     and v_payment.chargily_checkout_id <> v_checkout_id then
    raise exception 'BILLING_CHECKOUT_MISMATCH' using errcode = '22023';
  end if;

  -- Paid rows and held-for-review rows are never overwritten by a late
  -- failed/canceled/expired event. They require manual review / activation.
  if v_payment.status = 'paid' or v_payment.fulfillment_status <> 'none' then
    return v_payment;
  end if;

  if p_status = 'creation_failed'
     and (v_payment.chargily_checkout_id is not null or v_checkout_id is not null) then
    raise exception 'BILLING_STATE_CONFLICT: a checkout exists; do not mark creation_failed.'
      using errcode = '22023';
  end if;
  if p_status in ('failed', 'canceled', 'expired')
     and v_payment.chargily_checkout_id is null then
    raise exception 'BILLING_STATE_CONFLICT: a checkout ID is required to close a payment.'
      using errcode = '22023';
  end if;

  update public.store_payments
  set status = p_status,
      creation_failed_at = case when p_status = 'creation_failed' then now() else creation_failed_at end,
      failed_at = case when p_status = 'failed' then now() else failed_at end,
      canceled_at = case when p_status = 'canceled' then now() else canceled_at end,
      expired_at = case when p_status = 'expired' then now() else expired_at end,
      last_event = left(nullif(btrim(coalesce(p_last_event, p_status::text)), ''), 500),
      last_error = left(nullif(btrim(p_last_error), ''), 1000),
      reconcile_attempts = reconcile_attempts + case when coalesce(p_reconcile, false) then 1 else 0 end,
      last_reconciled_at = case when coalesce(p_reconcile, false) then now() else last_reconciled_at end,
      updated_at = now()
  where id = p_payment_id
  returning * into v_payment;

  return v_payment;
end;
$$;

-- Activate a subscription ONLY after authoritative paid validation.
-- Requires an exact checkout/amount/unit/mode match and a valid Rule D
-- decision under the store lock. Conflicts are preserved as
-- fulfillment_status = 'held_for_review' with an anomaly row; no plan change.
create or replace function public.activate_store_subscription(
  p_payment_id uuid,
  p_checkout_id text,
  p_chargily_amount integer,
  p_chargily_amount_unit text,
  p_livemode boolean,
  p_status public.billing_payment_status default 'paid',
  p_payment_method text default null,
  p_fees_on_merchant integer default null,
  p_fees_on_customer integer default null,
  p_force_review boolean default false
)
returns public.store_payments
language plpgsql security definer set search_path = '' as $$
declare
  v_store public.stores%rowtype;
  v_payment public.store_payments%rowtype;
  v_decision jsonb;
  v_limits jsonb;
  v_checkout_id text;
  v_mismatch boolean;
begin
  if p_payment_id is null
     or p_status is null or p_status <> 'paid'
     or p_checkout_id is null or char_length(btrim(p_checkout_id)) not between 1 and 255
     or p_chargily_amount is null or p_chargily_amount <= 0
     or p_chargily_amount_unit is null
     or p_chargily_amount_unit not in ('whole_dzd', 'centimes')
     or p_livemode is null
     or (p_fees_on_merchant is not null and p_fees_on_merchant < 0)
     or (p_fees_on_customer is not null and p_fees_on_customer < 0) then
    raise exception 'BILLING_VERIFICATION_REQUIRED: authoritative paid data is missing.'
      using errcode = '22023';
  end if;

  v_checkout_id := btrim(p_checkout_id);

  -- Consistent lock order: store, then payment.
  select * into v_store from public.stores
  where id = (select store_id from public.store_payments where id = p_payment_id)
  for update;
  if not found then
    raise exception 'BILLING_PAYMENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_payment
  from public.store_payments
  where id = p_payment_id and store_id = v_store.id
  for update;

  if v_payment.status = 'paid' and v_payment.fulfillment_status = 'applied' then
    -- Idempotent repeat: never extend the subscription twice.
    return v_payment;
  end if;

  if v_payment.chargily_checkout_id is null
     or v_payment.chargily_checkout_id <> v_checkout_id
     or v_payment.chargily_amount <> p_chargily_amount
     or v_payment.chargily_amount_unit <> p_chargily_amount_unit
     or v_payment.chargily_livemode <> p_livemode
     or v_payment.fulfillment_status = 'held_for_review'
     or coalesce(p_force_review, false) is true then
    v_mismatch := true;
  else
    v_mismatch := false;
  end if;

  if v_mismatch then
    update public.store_payments
    set status = case
          when v_payment.chargily_checkout_id = v_checkout_id
           and v_payment.chargily_amount = p_chargily_amount
           and v_payment.chargily_amount_unit = p_chargily_amount_unit
           and v_payment.chargily_livemode = p_livemode
          then 'paid'::public.billing_payment_status
          else status
        end,
        fulfillment_status = 'held_for_review',
        paid_at = case
          when v_payment.chargily_checkout_id = v_checkout_id
           and v_payment.chargily_amount = p_chargily_amount
           and v_payment.chargily_amount_unit = p_chargily_amount_unit
           and v_payment.chargily_livemode = p_livemode
          then coalesce(paid_at, now())
          else paid_at
        end,
        last_event = 'paid_held_for_review',
        last_error = 'BILLING_VERIFICATION_MISMATCH_OR_REVIEW',
        updated_at = now()
    where id = p_payment_id
    returning * into v_payment;

    perform public.record_billing_anomaly(
      'system',
      'PAID_BUT_HELD_FOR_REVIEW',
      v_store.id,
      v_payment.id,
      v_checkout_id,
      'paid',
      jsonb_build_object('reason_code', 'BILLING_VERIFICATION_MISMATCH_OR_REVIEW')
    );
    return v_payment;
  end if;

  -- Revalidate Rule D under the store lock before granting entitlement.
  v_decision := public.billing_rule_d_decide(
    v_store.plan, v_store.plan_started_at, v_store.plan_expires_at,
    v_payment.plan, v_payment.no_credit_ack, now()
  );
  if (v_decision ->> 'allowed')::boolean is not true then
    update public.store_payments
    set status = 'paid',
        fulfillment_status = 'held_for_review',
        paid_at = coalesce(paid_at, now()),
        last_event = 'paid_held_for_review',
        last_error = v_decision ->> 'code',
        updated_at = now()
    where id = p_payment_id
    returning * into v_payment;

    perform public.record_billing_anomaly(
      'system',
      'PAID_RULE_D_CONFLICT',
      v_store.id,
      v_payment.id,
      v_checkout_id,
      'paid',
      jsonb_build_object('reason_code', v_decision ->> 'code')
    );
    return v_payment;
  end if;

  v_limits := public.billing_plan_limits(v_payment.plan);

  update public.store_payments
  set status = 'paid',
      fulfillment_status = 'applied',
      paid_at = now(),
      -- Prefer the period computed at checkout-begin (locked under Rule D) for
      -- deterministic behavior; fall back to the revalidated decision.
      period_start = coalesce(v_payment.period_start, (v_decision ->> 'period_start')::timestamptz),
      period_end = coalesce(v_payment.period_end, (v_decision ->> 'period_end')::timestamptz),
      payment_method = coalesce(
        nullif(left(btrim(coalesce(p_payment_method, '')), 80), ''),
        payment_method
      ),
      fees_on_merchant = coalesce(p_fees_on_merchant, fees_on_merchant),
      fees_on_customer = coalesce(p_fees_on_customer, fees_on_customer),
      last_event = 'paid',
      last_error = null,
      last_reconciled_at = now(),
      updated_at = now()
  where id = p_payment_id
  returning * into v_payment;

  update public.stores
  set plan = v_payment.plan,
      plan_started_at = v_payment.period_start,
      plan_expires_at = v_payment.period_end,
      max_products = (v_limits ->> 'max_products')::integer,
      max_orders_per_month = (v_limits ->> 'max_orders_per_month')::integer,
      max_images = (v_limits ->> 'max_images')::integer,
      max_categories = (v_limits ->> 'max_categories')::integer,
      customer_emails_enabled = (v_limits ->> 'customer_emails_enabled')::boolean,
      updated_at = now()
  where id = v_store.id;

  return v_payment;
end;
$$;

-- Restrict EXECUTE on every new function: no PUBLIC/anon/authenticated access.
revoke all on function public.billing_plan_amount_dzd(public.store_plan) from public, anon, authenticated;
revoke all on function public.billing_plan_limits(public.store_plan) from public, anon, authenticated;
revoke all on function public.billing_rule_d_decide(public.store_plan, timestamptz, timestamptz, public.store_plan, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.billing_sanitize_json(jsonb) from public, anon, authenticated;
revoke all on function public.record_billing_anomaly(text, text, uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.begin_store_checkout(uuid, public.store_plan, integer, text, boolean, jsonb, boolean, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.attach_store_checkout(uuid, text, text, integer, text, boolean, public.billing_payment_status, jsonb, integer, integer) from public, anon, authenticated;
revoke all on function public.apply_store_payment_state(uuid, public.billing_payment_status, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.activate_store_subscription(uuid, text, integer, text, boolean, public.billing_payment_status, text, integer, integer, boolean) from public, anon, authenticated;

grant execute on function public.billing_plan_amount_dzd(public.store_plan) to service_role;
grant execute on function public.billing_plan_limits(public.store_plan) to service_role;
grant execute on function public.billing_rule_d_decide(public.store_plan, timestamptz, timestamptz, public.store_plan, boolean, timestamptz) to service_role;
grant execute on function public.billing_sanitize_json(jsonb) to service_role;
grant execute on function public.record_billing_anomaly(text, text, uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.begin_store_checkout(uuid, public.store_plan, integer, text, boolean, jsonb, boolean, uuid, timestamptz) to service_role;
grant execute on function public.attach_store_checkout(uuid, text, text, integer, text, boolean, public.billing_payment_status, jsonb, integer, integer) to service_role;
grant execute on function public.apply_store_payment_state(uuid, public.billing_payment_status, text, text, text, boolean) to service_role;
grant execute on function public.activate_store_subscription(uuid, text, integer, text, boolean, public.billing_payment_status, text, integer, integer, boolean) to service_role;
