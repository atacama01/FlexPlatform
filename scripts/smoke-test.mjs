/**
 * Local backend smoke test.
 *
 * Requires a running local Supabase instance with migrations applied:
 *   npm run db:start
 *   npm run db:reset
 *
 * Run:
 *   node scripts/smoke-test.mjs
 *
 * Optional endpoint checks (start `npm run build && npm run dev:functions`):
 *   $env:API_BASE_URL="http://127.0.0.1:8788"; node scripts/smoke-test.mjs
 *
 * The script reads SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY from the process
 * environment, `.dev.vars`, or the local Supabase status output, and the anon
 * key from `SUPABASE_ANON_KEY`, `.env.local`, or `supabase status`.
 *
 * It creates temporary users, products, orders, and payment methods and removes
 * them at the end. It is intended for local databases only.
 */

import { existsSync, readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const root = process.cwd()
const results = []
let failures = 0

function readEnvFile(path) {
  if (!existsSync(path)) return {}
  const values = {}
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const index = line.indexOf('=')
    if (index === -1) continue
    const key = line.slice(0, index).trim()
    let value = line.slice(index + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    values[key] = value
  }
  return values
}

const devVars = readEnvFile(`${root}/.dev.vars`)
const localEnv = readEnvFile(`${root}/.env.local`)

const supabaseUrl =
  process.env.SUPABASE_URL ||
  devVars.SUPABASE_URL ||
  localEnv.VITE_SUPABASE_URL ||
  'http://127.0.0.1:54321'
const serviceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || devVars.SUPABASE_SERVICE_ROLE_KEY
const anonKey =
  process.env.SUPABASE_ANON_KEY ||
  localEnv.VITE_SUPABASE_ANON_KEY ||
  devVars.SUPABASE_ANON_KEY ||
  ''

if (!serviceKey) {
  console.error(
    'Missing SUPABASE_SERVICE_ROLE_KEY. Copy .dev.vars.example to .dev.vars and run `supabase status`.',
  )
  process.exit(1)
}
if (!anonKey) {
  console.error(
    'Missing SUPABASE_ANON_KEY. Set it in the environment or add VITE_SUPABASE_ANON_KEY to .env.local.',
  )
  process.exit(1)
}

function record(name, passed, detail = '') {
  results.push({ name, passed, detail })
  if (passed) {
    console.log(`PASS  ${name}`)
  } else {
    failures += 1
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

async function check(name, fn) {
  try {
    const detail = await fn()
    record(name, true, detail || '')
  } catch (error) {
    record(name, false, error instanceof Error ? error.message : String(error))
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function assertNoError(result, label) {
  if (result.error) {
    throw new Error(`${label}: ${result.error.message}`)
  }
  return result
}

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
const sellerEmail = `smoke-seller-${suffix}@example.com`
const buyerEmail = `smoke-buyer-${suffix}@example.com`
const password = `Smoke-${suffix}-pass!`
const categorySlug = `smoke-category-${suffix}`

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const anon = createClient(supabaseUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const seller = createClient(supabaseUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const buyer = createClient(supabaseUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const created = {
  users: [],
  orders: [],
  products: [],
  categories: [],
  paymentMethods: [],
}
let originalSettings = null
let originalRate = null
let originalSlug = null
let mainProduct = null
let rateHash = null

function orderPayload(overrides = {}) {
  return {
    idempotency_key: crypto.randomUUID(),
    customer_name: 'Smoke Test Customer',
    customer_phone: '0555123456',
    customer_email: 'customer@example.com',
    wilaya_code: 16,
    commune: 'Bab Ezzouar',
    delivery_address: '12 Rue des Oliviers, building B',
    delivery_method: 'HOME',
    payment_method: 'COD',
    notes: 'Smoke test order',
    expected_subtotal_dzd: mainProduct.price_dzd,
    expected_shipping_fee_dzd: 600,
    ip_hash: `smoke-${suffix}`,
    items: [{ product_id: mainProduct.id, quantity: 1 }],
    ...overrides,
  }
}

async function rpcCreate(payload) {
  const result = await admin.rpc('create_order', { p_payload: payload })
  assertNoError(result, 'create_order')
  return result.data
}

async function productStock() {
  const result = await admin
    .from('products')
    .select('stock_quantity')
    .eq('id', mainProduct.id)
    .single()
  assertNoError(result, 'read stock')
  return result.data.stock_quantity
}

async function cleanup() {
  console.log('\nCleaning up…')

  if (originalSettings) {
    const { error } = await admin
      .from('store_settings')
      .update({
        is_open: originalSettings.is_open,
        home_delivery_enabled: originalSettings.home_delivery_enabled,
        pickup_point_enabled: originalSettings.pickup_point_enabled,
        pickup_point_info: originalSettings.pickup_point_info,
        cash_on_delivery_enabled: originalSettings.cash_on_delivery_enabled,
        payment_page_enabled: originalSettings.payment_page_enabled,
        payment_slug: originalSlug || originalSettings.payment_slug,
      })
      .eq('id', 1)
    if (error) console.error(`cleanup settings: ${error.message}`)
  }

  if (originalRate) {
    const { error } = await admin
      .from('shipping_rates')
      .update({
        home_fee_dzd: originalRate.home_fee_dzd,
        pickup_fee_dzd: originalRate.pickup_fee_dzd,
      })
      .eq('wilaya_code', 16)
    if (error) console.error(`cleanup shipping: ${error.message}`)
  }

  for (const orderId of created.orders) {
    const { data } = await admin
      .from('orders')
      .select('status')
      .eq('id', orderId)
      .maybeSingle()
    if (data && data.status !== 'CANCELLED') {
      await admin.from('orders').update({ status: 'CANCELLED' }).eq('id', orderId)
    }
  }

  if (created.orders.length > 0) {
    const { error } = await admin.from('orders').delete().in('id', created.orders)
    if (error) console.error(`cleanup orders: ${error.message}`)
  }

  if (rateHash) {
    const { error } = await admin.from('orders').delete().eq('ip_hash', rateHash)
    if (error) console.error(`cleanup rate-limit orders: ${error.message}`)
  }

  if (created.paymentMethods.length > 0) {
    const { error } = await admin
      .from('payment_methods')
      .delete()
      .in('id', created.paymentMethods)
    if (error) console.error(`cleanup payment methods: ${error.message}`)
  }

  if (created.products.length > 0) {
    const { error } = await admin.from('products').delete().in('id', created.products)
    if (error) console.error(`cleanup products: ${error.message}`)
  }

  if (created.categories.length > 0) {
    const { error } = await admin
      .from('categories')
      .delete()
      .in('id', created.categories)
    if (error) console.error(`cleanup categories: ${error.message}`)
  }

  for (const userId of created.users) {
    const { error } = await admin.auth.admin.deleteUser(userId)
    if (error) console.error(`cleanup user: ${error.message}`)
  }

  console.log('Cleanup finished.')
}

async function main() {
  console.log(`Supabase: ${supabaseUrl}`)
  console.log(`Run id:   ${suffix}\n`)

  await check('store settings exist and are publicly readable', async () => {
    const result = await anon
      .from('store_settings')
      .select('store_name, payment_slug, is_open')
      .eq('id', 1)
      .maybeSingle()
    assertNoError(result, 'anon settings read')
    assert(result.data, 'no store_settings row')
    assert(result.data.store_name.length > 0, 'store name is empty')
    assert(/^[0-9a-f]{32}$/.test(result.data.payment_slug), 'slug is not 32 hex chars')
  })

  await check('58 wilaya shipping rows exist', async () => {
    const result = await anon.from('shipping_rates').select('wilaya_code')
    assertNoError(result, 'anon shipping read')
    assert(result.data.length === 58, `expected 58 rows, found ${result.data.length}`)
  })

  await check('columns contain no duplicate or missing wilaya codes', async () => {
    const codes = new Set((await anon.from('shipping_rates').select('wilaya_code')).data.map((row) => row.wilaya_code))
    assert(codes.size === 58, `expected 58 unique codes, found ${codes.size}`)
    for (let code = 1; code <= 58; code += 1) {
      assert(codes.has(code), `missing wilaya code ${code}`)
    }
  })

  await check('anon cannot read orders or payment methods', async () => {
    const orders = assertNoError(await anon.from('orders').select('id'), 'orders read')
    const methods = assertNoError(
      await anon.from('payment_methods').select('id'),
      'payment methods read',
    )
    assert(orders.data.length === 0, 'anon can read orders')
    assert(methods.data.length === 0, 'anon can read payment methods')
  })

  await check('anon cannot insert or update catalogue data', async () => {
    const insert = await anon
      .from('products')
      .insert({ name: 'Anon product', price_dzd: 100, stock_quantity: 1 })
      .select('id')
    assert(insert.error, 'anon product insert unexpectedly succeeded')

    const update = await anon
      .from('store_settings')
      .update({ store_name: 'Hacked' })
      .eq('id', 1)
      .select('id')
    const updated = update.data?.length || 0
    assert(update.error || updated === 0, 'anon settings update unexpectedly succeeded')
  })

  await check('anon cannot execute the order function', async () => {
    const result = await anon.rpc('create_order', {
      p_payload: { idempotency_key: crypto.randomUUID() },
    })
    assert(result.error, 'anon create_order unexpectedly succeeded')
    assert(
      result.error.code === '42501' ||
        result.error.message.toLowerCase().includes('permission'),
      `unexpected anon error: ${result.error.code} ${result.error.message}`,
    )
  })

  const settingsResult = assertNoError(
    await admin.from('store_settings').select('*').eq('id', 1).single(),
    'read settings',
  )
  originalSettings = settingsResult.data
  originalSlug = originalSettings.payment_slug

  const rateResult = assertNoError(
    await admin
      .from('shipping_rates')
      .select('*')
      .eq('wilaya_code', 16)
      .single(),
    'read shipping rate',
  )
  originalRate = rateResult.data

  await check('create seller and buyer auth users', async () => {
    const sellerResult = await admin.auth.admin.createUser({
      email: sellerEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Smoke Seller' },
    })
    assertNoError(sellerResult, 'create seller')
    created.users.push(sellerResult.data.user.id)

    const buyerResult = await admin.auth.admin.createUser({
      email: buyerEmail,
      password,
      email_confirm: true,
    })
    assertNoError(buyerResult, 'create buyer')
    created.users.push(buyerResult.data.user.id)
  })

  await check('profile trigger creates profile rows', async () => {
    const result = await admin
      .from('profiles')
      .select('id, is_seller')
      .in('id', created.users)
    assertNoError(result, 'read profiles')
    assert(result.data.length === 2, `expected 2 profiles, found ${result.data.length}`)
    assert(result.data.every((profile) => profile.is_seller === false), 'new user is a seller')
  })

  await check('grant seller flag to the seller only', async () => {
    const result = await admin
      .from('profiles')
      .update({ is_seller: true })
      .eq('id', created.users[0])
      .select('id, is_seller')
      .single()
    assertNoError(result, 'grant seller')
    assert(result.data.is_seller === true, 'seller flag not set')
  })

  await check('seller and buyer can sign in', async () => {
    const sellerSignIn = await seller.auth.signInWithPassword({
      email: sellerEmail,
      password,
    })
    assertNoError(sellerSignIn, 'seller sign-in')
    const buyerSignIn = await buyer.auth.signInWithPassword({
      email: buyerEmail,
      password,
    })
    assertNoError(buyerSignIn, 'buyer sign-in')
  })

  await check('non-seller cannot read orders or write products', async () => {
    const orders = assertNoError(await buyer.from('orders').select('id'), 'buyer orders')
    assert(orders.data.length === 0, 'buyer can read orders')

    const insert = await buyer
      .from('products')
      .insert({ name: 'Buyer product', price_dzd: 100, stock_quantity: 1 })
      .select('id')
    assert(insert.error, 'non-seller product insert unexpectedly succeeded')
  })

  await check('seller can manage categories and products', async () => {
    const category = assertNoError(
      await seller
        .from('categories')
        .insert({ name: `Smoke category ${suffix}`, slug: categorySlug })
        .select('id')
        .single(),
      'create category',
    )
    created.categories.push(category.data.id)

    const product = assertNoError(
      await seller
        .from('products')
        .insert({
          name: `Smoke product ${suffix}`,
          description: 'Temporary product created by the smoke test.',
          price_dzd: 3000,
          stock_quantity: 30,
          category_id: category.data.id,
          is_active: true,
        })
        .select('*')
        .single(),
      'create product',
    )
    created.products.push(product.data.id)
    mainProduct = product.data

    const updated = assertNoError(
      await seller
        .from('products')
        .update({ description: 'Updated by the smoke test.' })
        .eq('id', product.data.id)
        .select('description')
        .single(),
      'update product',
    )
    assert(updated.data.description === 'Updated by the smoke test.', 'product update missing')
  })

  await check('seller can configure shipping, payment, and store settings', async () => {
    const shipping = await seller
      .from('shipping_rates')
      .update({ home_fee_dzd: 600, pickup_fee_dzd: 400 })
      .eq('wilaya_code', 16)
      .select('home_fee_dzd, pickup_fee_dzd')
      .single()
    assertNoError(shipping, 'update shipping')
    assert(shipping.data.home_fee_dzd === 600, 'home fee not saved')

    const method = assertNoError(
      await seller
        .from('payment_methods')
        .insert({
          label: `Smoke CCP ${suffix}`,
          holder_name: 'Smoke Seller',
          bank_name: 'Algérie Poste',
          account_number: `0000${suffix}`,
          instructions: 'Include the order number.',
          is_enabled: true,
        })
        .select('id')
        .single(),
      'create payment method',
    )
    created.paymentMethods.push(method.data.id)

    const hidden = assertNoError(
      await seller
        .from('payment_methods')
        .insert({
          label: `Hidden method ${suffix}`,
          holder_name: 'Smoke Seller',
          account_number: 'hidden-account',
          is_enabled: false,
        })
        .select('id')
        .single(),
      'create hidden payment method',
    )
    created.paymentMethods.push(hidden.data.id)

    const settings = await seller
      .from('store_settings')
      .update({
        is_open: true,
        home_delivery_enabled: true,
        pickup_point_enabled: true,
        pickup_point_info: 'Ask the seller for the pickup address.',
        cash_on_delivery_enabled: true,
        payment_page_enabled: true,
      })
      .eq('id', 1)
      .select('*')
      .single()
    assertNoError(settings, 'update settings')
    assert(settings.data.payment_page_enabled === true, 'payment page not enabled')
  })

  await check('checkout flags expose only booleans', async () => {
    const result = assertNoError(
      await anon.rpc('get_checkout_flags'),
      'get_checkout_flags',
    )
    assert(result.data.cod_enabled === true, 'COD flag should be true')
    assert(result.data.manual_payment_available === true, 'manual flag should be true')
    assert(result.data.payment_page_enabled === true, 'page flag should be true')
    assert(!('account_number' in result.data), 'checkout flags leaked payment data')
  })

  await check('payment page hides disabled methods and unknown slugs', async () => {
    const slug = originalSettings.payment_slug
    const page = assertNoError(
      await anon.rpc('get_public_payment_page', { p_slug: slug }),
      'public payment page',
    )
    assert(page.data && page.data.ok === true, 'payment page did not return data')
    assert(page.data.methods.length === 1, `expected 1 enabled method, found ${page.data.methods.length}`)
    assert(
      page.data.methods[0].label.startsWith('Smoke CCP'),
      'unexpected payment method returned',
    )
    assert(!('is_enabled' in page.data.methods[0]), 'payment page leaked internal fields')

    const wrong = assertNoError(
      await anon.rpc('get_public_payment_page', { p_slug: 'not-the-slug' }),
      'wrong slug',
    )
    assert(wrong.data === null, 'wrong slug returned data')
  })

  await check('COD order recalculates prices and reserves stock', async () => {
    const before = await productStock()
    const result = await rpcCreate(
      orderPayload({
        expected_subtotal_dzd: mainProduct.price_dzd * 2,
        items: [{ product_id: mainProduct.id, quantity: 2 }],
      }),
    )
    assert(result.ok === true, `order failed: ${result.code} ${result.message}`)
    assert(result.order.total_dzd === mainProduct.price_dzd * 2 + 600, 'wrong total')
    assert(result.order.status === 'NEW', 'new order status is not NEW')
    assert(/^ORD-\d{4}-\d{4,}$/.test(result.order.order_number), 'bad order number')
    created.orders.push(result.order.id)

    const after = await productStock()
    assert(after === before - 2, `stock did not decrement: ${before} -> ${after}`)
  })

  await check('retry with the same idempotency key returns the same order', async () => {
    const first = created.orders.length > 0 ? created.orders[0] : null
    assert(first, 'no order to retry')
    const original = assertNoError(
      await admin.from('orders').select('*').eq('id', first).single(),
      'read original order',
    )
    const before = await productStock()
    const result = await rpcCreate({
      ...orderPayload({
        expected_subtotal_dzd: mainProduct.price_dzd * 2,
        items: [{ product_id: mainProduct.id, quantity: 2 }],
      }),
      idempotency_key: original.data.idempotency_key,
    })
    assert(result.ok === true, 'retry failed')
    assert(result.order.id === first, 'retry created a different order')
    assert((await productStock()) === before, 'retry changed stock')
  })

  await check('price mismatch is rejected without side effects', async () => {
    const before = await productStock()
    const result = await rpcCreate(
      orderPayload({ expected_subtotal_dzd: 1 }),
    )
    assert(result.ok === false && result.code === 'PRICE_CHANGED', `unexpected result: ${result.code}`)
    assert((await productStock()) === before, 'price rejection changed stock')
  })

  await check('insufficient stock is rejected', async () => {
    const result = await rpcCreate(
      orderPayload({
        expected_subtotal_dzd: mainProduct.price_dzd * 99,
        items: [{ product_id: mainProduct.id, quantity: 99 }],
      }),
    )
    assert(
      result.ok === false && result.code === 'INSUFFICIENT_STOCK',
      `unexpected result: ${result.code}`,
    )
  })

  await check('manual payment order succeeds while the page is enabled', async () => {
    const result = await rpcCreate(
      orderPayload({
        payment_method: 'MANUAL',
        delivery_method: 'PICKUP',
        expected_shipping_fee_dzd: 400,
      }),
    )
    assert(result.ok === true, `manual order failed: ${result.code} ${result.message}`)
    assert(result.order.payment_method === 'MANUAL', 'wrong payment method')
    assert(result.order.shipping_fee_dzd === 400, 'pickup fee not applied')
    assert(result.order.pickup_point_info, 'pickup instructions missing')
    created.orders.push(result.order.id)
  })

  await check('manual payment is rejected when the page is disabled', async () => {
    assertNoError(
      await seller
        .from('store_settings')
        .update({ payment_page_enabled: false })
        .eq('id', 1),
      'disable payment page',
    )
    const result = await rpcCreate(orderPayload({ payment_method: 'MANUAL' }))
    assert(
      result.ok === false && result.code === 'PAYMENT_UNAVAILABLE',
      `unexpected result: ${result.code}`,
    )
  })

  await check('disabling COD is enforced by the order function', async () => {
    assertNoError(
      await seller
        .from('store_settings')
        .update({ cash_on_delivery_enabled: false })
        .eq('id', 1),
      'disable COD',
    )
    const result = await rpcCreate(orderPayload())
    assert(
      result.ok === false && result.code === 'PAYMENT_UNAVAILABLE',
      `unexpected result: ${result.code}`,
    )
    assertNoError(
      await seller
        .from('store_settings')
        .update({ cash_on_delivery_enabled: true, payment_page_enabled: true })
        .eq('id', 1),
      'restore flags',
    )
  })

  await check('closing the store blocks new orders', async () => {
    assertNoError(
      await seller
        .from('store_settings')
        .update({ is_open: false })
        .eq('id', 1),
      'close store',
    )
    const result = await rpcCreate(orderPayload())
    assert(
      result.ok === false && result.code === 'STORE_CLOSED',
      `unexpected result: ${result.code}`,
    )
    assertNoError(
      await seller
        .from('store_settings')
        .update({ is_open: true })
        .eq('id', 1),
      'open store',
    )
  })

  await check('unconfigured shipping route is rejected', async () => {
    const before = await productStock()
    const result = await rpcCreate(orderPayload({ wilaya_code: 1, expected_shipping_fee_dzd: 0 }))
    assert(
      result.ok === false && result.code === 'SHIPPING_UNAVAILABLE',
      `unexpected result: ${result.code}`,
    )
    assert((await productStock()) === before, 'shipping rejection changed stock')
  })

  await check('cancelling restores stock exactly once and cannot be reopened', async () => {
    const orderId = created.orders[0]
    const before = await productStock()
    const first = await seller
      .from('orders')
      .update({ status: 'CANCELLED' })
      .eq('id', orderId)
      .select('status, stock_restored')
      .single()
    assertNoError(first, 'cancel order')
    assert(first.data.status === 'CANCELLED', 'status not cancelled')
    assert(first.data.stock_restored === true, 'stock_restored flag not set')
    assert((await productStock()) === before + 2, 'stock not restored by 2')

    const second = await seller
      .from('orders')
      .update({ status: 'CONFIRMED' })
      .eq('id', orderId)
      .select('status')
      .single()
    assert(second.error, 'cancelled order was reopened')
    assert((await productStock()) === before + 2, 'failed reopen changed stock')
  })

  await check('seller can regenerate the payment slug, anon cannot', async () => {
    const anonAttempt = await anon.rpc('regenerate_payment_slug')
    assert(anonAttempt.error, 'anon regenerated the payment slug')

    const result = assertNoError(
      await seller.rpc('regenerate_payment_slug'),
      'regenerate slug',
    )
    assert(typeof result.data === 'string' && /^[0-9a-f]{32}$/.test(result.data), 'bad new slug')
    assert(result.data !== originalSlug, 'slug did not change')

    const oldPage = assertNoError(
      await anon.rpc('get_public_payment_page', { p_slug: originalSlug }),
      'old slug page',
    )
    assert(oldPage.data === null, 'old slug still works')
  })

  await check('rate limit rejects the eleventh order in 15 minutes', async () => {
    rateHash = `smoke-rate-${suffix}`
    const rows = Array.from({ length: 10 }).map((_, index) => ({
      order_number: `TEST-${suffix}-${index}`,
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Rate Limit Customer',
      customer_phone: '0555123456',
      wilaya_code: 16,
      wilaya_name: 'Alger',
      commune: 'Bab Ezzouar',
      delivery_address: '12 Rue des Oliviers',
      delivery_method: 'HOME',
      payment_method: 'COD',
      subtotal_dzd: 1000,
      shipping_fee_dzd: 0,
      total_dzd: 1000,
      ip_hash: rateHash,
    }))
    const inserted = await admin.from('orders').insert(rows)
    assertNoError(inserted, 'insert rate-limit orders')

    const result = await rpcCreate(orderPayload({ ip_hash: rateHash }))
    assert(
      result.ok === false && result.code === 'RATE_LIMITED',
      `unexpected result: ${result.code}`,
    )
  })

  await check('an API order can be submitted and retried idempotently', async () => {
    const apiBase = process.env.API_BASE_URL
    if (!apiBase) {
      return 'skipped (set API_BASE_URL to test the Cloudflare Function)'
    }

    const body = {
      idempotencyKey: crypto.randomUUID(),
      customer: {
        fullName: 'API Smoke Customer',
        phone: '0555123456',
        email: 'api-smoke@example.com',
        wilayaCode: 16,
        commune: 'Bab Ezzouar',
        address: '12 Rue des Oliviers, building B',
        notes: 'API smoke test',
      },
      items: [{ productId: mainProduct.id, quantity: 1 }],
      deliveryMethod: 'HOME',
      paymentMethod: 'COD',
      expectedSubtotalDzd: mainProduct.price_dzd,
      expectedShippingFeeDzd: 600,
    }

    const spam = await fetch(`${apiBase}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, website: 'bot-filled' }),
    })
    assert(spam.status === 400, `honeypot returned ${spam.status}`)
    const spamBody = await spam.json()
    assert(spamBody.error.code === 'SPAM_REJECTED', 'wrong honeypot error code')

    const invalid = await fetch(`${apiBase}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, customer: { ...body.customer, phone: '123' } }),
    })
    assert(invalid.status === 400, `invalid phone returned ${invalid.status}`)

    const first = await fetch(`${apiBase}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const firstBody = await first.json()
    assert(first.status === 201, `order endpoint returned ${first.status}: ${JSON.stringify(firstBody)}`)
    assert(firstBody.order?.orderNumber, 'order number missing from API response')
    created.orders.push(firstBody.order.id)

    const second = await fetch(`${apiBase}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const secondBody = await second.json()
    assert(second.status === 201, `retry returned ${second.status}`)
    assert(
      secondBody.order?.orderNumber === firstBody.order.orderNumber,
      'retry created a different order',
    )
  })

  // Keep the store open for manual UI testing.
  await check('store is left in a usable local state', async () => {
    const result = await admin
      .from('store_settings')
      .select('is_open, payment_page_enabled')
      .eq('id', 1)
      .single()
    assertNoError(result, 'read final settings')
    assert(result.data.is_open === true, 'store is closed')
  })
}

try {
  await main()
} catch (error) {
  failures += 1
  console.error(`\nUnexpected failure: ${error instanceof Error ? error.stack : error}`)
} finally {
  await cleanup()
}

console.log(`\n${results.filter((result) => result.passed).length}/${results.length} checks passed.`)
if (failures > 0) {
  console.error(`${failures} check(s) failed.`)
  process.exit(1)
}
console.log('All smoke checks passed.')
