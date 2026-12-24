import { createClient } from '@supabase/supabase-js'
import { displayStoreName } from '../_lib/brand'
import { resolveSellerRecipient, sendOrderEmails } from '../_lib/email'
import type { Env, RpcOrder, RpcResult } from '../_lib/types'
import {
  orderRequestSchema,
  validationFields,
} from '../_lib/validation'

const MAX_BODY_BYTES = 64 * 1024

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function apiError(
  code: string,
  message: string,
  status: number,
  fields?: Record<string, string>,
): Response {
  return jsonResponse({ error: { code, message, ...(fields ? { fields } : {}) } }, status)
}

function hashIp(ip: string, salt: string): Promise<string> {
  const encoder = new TextEncoder()
  return crypto.subtle
    .digest('SHA-256', encoder.encode(`${salt}:${ip}`))
    .then((buffer) =>
      Array.from(new Uint8Array(buffer))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join(''),
    )
}

function statusForCode(code: string | undefined): number {
  switch (code) {
    case 'RATE_LIMITED':
      return 429
    case 'STORE_LIMIT_REACHED':
      return 409
    case 'STORE_SUSPENDED':
    case 'PLATFORM_PAUSED':
      return 503
    case 'STORE_CLOSED':
    case 'PRODUCT_UNAVAILABLE':
    case 'INSUFFICIENT_STOCK':
    case 'PRICE_CHANGED':
      return 409
    case 'SHIPPING_UNAVAILABLE':
    case 'PAYMENT_UNAVAILABLE':
      return 422
    case 'STORE_NOT_READY':
      return 503
    default:
      return 400
  }
}

function normalizeOrder(order: RpcOrder) {
  return {
    id: order.id,
    orderNumber: order.order_number,
    customerName: order.customer_name,
    customerPhone: order.customer_phone,
    customerEmail: order.customer_email,
    wilayaCode: order.wilaya_code,
    wilayaName: order.wilaya_name,
    commune: order.commune,
    deliveryAddress: order.delivery_address,
    deliveryMethod: order.delivery_method,
    pickupPointInfo: order.pickup_point_info,
    notes: order.notes,
    paymentMethod: order.payment_method,
    subtotalDzd: order.subtotal_dzd,
    shippingFeeDzd: order.shipping_fee_dzd,
    totalDzd: order.total_dzd,
    status: order.status,
    createdAt: order.created_at,
    items: order.items.map((item) => ({
      productName: item.product_name,
      unitPriceDzd: item.unit_price_dzd,
      quantity: item.quantity,
      lineTotalDzd: item.line_total_dzd,
      offerQuantity: item.offer_quantity ?? null,
      offerTotalDzd: item.offer_total_dzd ?? null,
    })),
  }
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env, waitUntil } = context

  if (request.method !== 'POST') {
    return apiError('METHOD_NOT_ALLOWED', 'Use POST to create an order.', 405)
  }

  const contentType = request.headers.get('Content-Type') || ''
  if (!contentType.toLowerCase().includes('application/json')) {
    return apiError('INVALID_CONTENT_TYPE', 'Send the order as JSON.', 415)
  }

  const contentLength = Number(request.headers.get('Content-Length') || '0')
  if (contentLength > MAX_BODY_BYTES) {
    return apiError('PAYLOAD_TOO_LARGE', 'The order request is too large.', 413)
  }

  let rawBody: string
  try {
    rawBody = await request.text()
  } catch {
    return apiError('INVALID_REQUEST', 'The request could not be read.', 400)
  }

  if (rawBody.length > MAX_BODY_BYTES) {
    return apiError('PAYLOAD_TOO_LARGE', 'The order request is too large.', 413)
  }

  let body: unknown
  try {
    body = JSON.parse(rawBody)
  } catch {
    return apiError('INVALID_JSON', 'The request body must be valid JSON.', 400)
  }

  const parsed = orderRequestSchema.safeParse(body)
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Please review the highlighted fields.',
      400,
      validationFields(parsed.error),
    )
  }

  const data = parsed.data

  // Bots often fill every field, including hidden ones.
  if (data.website && data.website.trim() !== '') {
    return apiError('SPAM_REJECTED', 'The order could not be submitted.', 400)
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[orders] Missing Supabase server configuration.')
    return apiError(
      'SERVER_NOT_CONFIGURED',
      'The store is not configured to accept orders yet.',
      503,
    )
  }

  const salt =
    env.IP_HASH_SALT ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    'flexstore-local-ip-rate-limit'
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  const ipHash = await hashIp(ip, salt)

  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })

  // The RPC is idempotent: a retry returns the original order. Remember that
  // it already existed so a retry cannot send a second seller notification.
  const { data: existingOrder } = await admin
    .from('orders')
    .select('id')
    .eq('idempotency_key', data.idempotencyKey)
    .maybeSingle()
  const isNewOrder = !existingOrder

  const { data: rpcData, error: rpcError } = await admin.rpc('create_order', {
    p_payload: {
      idempotency_key: data.idempotencyKey,
      store_id: data.storeId,
      customer_name: data.customer.fullName,
      customer_phone: data.customer.phone,
      customer_email: data.customer.email || null,
      wilaya_code: data.customer.wilayaCode,
      commune: data.customer.commune,
      delivery_address: data.customer.address,
      delivery_method: data.deliveryMethod,
      payment_method: 'COD',
      notes: data.customer.notes || null,
      expected_subtotal_dzd: data.expectedSubtotalDzd,
      expected_shipping_fee_dzd: data.expectedShippingFeeDzd,
      ip_hash: ipHash,
      items: data.items.map((item) => ({
        product_id: item.productId,
        quantity: item.quantity,
        tier_quantity: item.tierQuantity ?? null,
      })),
    },
  })

  if (rpcError) {
    console.error('[orders] create_order RPC failed', {
      code: rpcError.code,
      message: rpcError.message,
    })
    return apiError(
      'ORDER_FAILED',
      'The order could not be saved. Please try again or contact the store.',
      500,
    )
  }

  const result = rpcData as RpcResult | null
  if (!result || result.ok !== true || !result.order) {
    const code = result?.code || 'ORDER_FAILED'
    const message =
      result?.message ||
      'The order could not be submitted. Please review your cart and try again.'
    return apiError(code, message, statusForCode(code))
  }

  const order = result.order

  // Trust the store resolved by the RPC rather than any client value.
  const storeId = order.store_id || result.store?.id
  const [settingsResult, storeResult] = await Promise.all([
    storeId
      ? admin
          .from('store_settings')
          .select('store_name, contact_email, notification_email')
          .eq('store_id', storeId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    storeId
      ? admin
          .from('stores')
          .select('plan, owner_user_id')
          .eq('id', storeId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const settings = settingsResult.data
  const store = storeResult.data

  const storeName = displayStoreName(env, {
    slug: result.store?.slug,
    name: settings?.store_name || result.store?.name,
  })
  // Dashboard/order links must always stay on the original platform domain.
  const siteUrl = env.SITE_URL || new URL(request.url).origin

  if (!isNewOrder) {
    console.info(
      `[email] skipped for ${order.order_number}: idempotent retry.`,
    )
    return jsonResponse({ order: normalizeOrder(order) }, 201)
  }

  let ownerEmail: string | null = null
  if (store?.owner_user_id) {
    const { data: owner, error: ownerError } = await admin.auth.admin.getUserById(
      store.owner_user_id,
    )
    if (ownerError) {
      console.warn(`[email] could not resolve owner email for ${order.order_number}`, ownerError.message)
    }
    ownerEmail = owner?.user?.email ?? null
  }

  waitUntil(
    sendOrderEmails(env, order, storeName, siteUrl, {
      plan: store?.plan,
      sellerRecipient: resolveSellerRecipient([
        settings?.notification_email,
        ownerEmail,
        settings?.contact_email,
      ]),
      customerEmailsEnabled: result.store?.customer_emails_enabled ?? false,
    }).catch((error: unknown) => {
      console.error(
        `[email] notification failed for ${order.order_number}`,
        error instanceof Error ? error.message : error,
      )
    }),
  )

  return jsonResponse({ order: normalizeOrder(order) }, 201)
}
