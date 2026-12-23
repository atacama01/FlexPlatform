/**
 * Local-only regression test for migration 0024_store_seller_update_hardening.sql.
 *
 * Exercises the real PostgREST + JWT path used by the seller Settings form
 * (src/pages/admin/settings/form.tsx) and verifies that privileged columns on
 * public.stores cannot be modified by sellers or anonymous users.
 *
 * Requires a running local Supabase stack with migrations applied:
 *   npm run db:start
 *   npm run db:reset
 *   node scripts/test-store-permissions.mjs
 *
 * Refuses to run against any non-local Supabase URL.
 */

import { existsSync, readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const root = process.cwd()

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

let parsedUrl
try {
  parsedUrl = new URL(supabaseUrl)
} catch {
  console.error('Invalid SUPABASE_URL.')
  process.exit(1)
}
if (
  !(/^127\.\d+\.\d+\.\d+$/.test(parsedUrl.hostname) ||
    parsedUrl.hostname === 'localhost') ||
  !['54321', '54322'].includes(parsedUrl.port)
) {
  console.error(
    `Refusing to run: ${supabaseUrl} is not a local Supabase instance. ` +
      'This script creates and deletes temporary stores and users.',
  )
  process.exit(1)
}
if (!serviceKey || !anonKey) {
  console.error('Missing local SUPABASE_SERVICE_ROLE_KEY or anon key.')
  process.exit(1)
}

const results = []
let failures = 0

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

function assertPermissionDenied(result, label) {
  assert(result.error, `${label}: unexpectedly succeeded`)
  assert(
    result.error.code === '42501' ||
      /permission denied|row-level security/i.test(result.error.message),
    `${label}: expected a permission error, got ${result.error.code} ${result.error.message}`,
  )
}

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const anon = createClient(supabaseUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
const password = `StorePerm-${suffix}-pass!`
const sellerOneEmail = `perm-seller-one-${suffix}@example.com`
const sellerTwoEmail = `perm-seller-two-${suffix}@example.com`

const created = { userIds: [], storeIds: [] }
let sellerOne = null
let sellerTwo = null
let storeOneId = null
let storeTwoId = null

// Exact column set written by src/pages/admin/settings/form.tsx.
const allowedSettings = {
  name: 'Settings Form Name',
  theme_primary_color: '#123456',
  theme_secondary_color: '#abcdef',
  theme_accent_color: '#654321',
  accent_color: '#123456',
  mascot_enabled: false,
  mascot_pack: 'fennec',
  font_family: 'classic',
  font_scope: 'titles',
}

const privilegedPayloads = {
  plan: { plan: 'pro' },
  status: { status: 'suspended' },
  max_products: { max_products: 100 },
  max_orders_per_month: { max_orders_per_month: 1000 },
  max_images: { max_images: 100 },
  max_categories: { max_categories: 20 },
  customer_emails_enabled: { customer_emails_enabled: true },
  remove_branding: { remove_branding: true },
  owner_user_id: null,
  slug: { slug: `hijacked-${suffix}` },
  'all four limits': {
    max_products: 100,
    max_orders_per_month: 1000,
    max_images: 100,
    max_categories: 20,
  },
}

async function cleanup() {
  console.log('\nCleaning up temporary test data…')
  if (created.storeIds.length > 0) {
    const { error } = await admin.from('stores').delete().in('id', created.storeIds)
    if (error) console.error(`cleanup stores: ${error.message}`)
  }
  for (const userId of created.userIds) {
    const { error } = await admin.auth.admin.deleteUser(userId)
    if (error) console.error(`cleanup user: ${error.message}`)
  }
  console.log('Cleanup finished.')
}

async function main() {
  console.log(`Supabase (local): ${supabaseUrl}`)
  console.log(`Run id: ${suffix}\n`)

  await check('create two temporary sellers and stores', async () => {
    for (const email of [sellerOneEmail, sellerTwoEmail]) {
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      })
      assert(!error, `createUser(${email}): ${error?.message}`)
      created.userIds.push(data.user.id)
    }

    const rows = [
      {
        slug: `perm-store-one-${suffix}`,
        name: 'Original One',
        owner_user_id: created.userIds[0],
        plan: 'starter',
        status: 'active',
        max_products: 30,
        max_orders_per_month: 100,
        max_images: 50,
        max_categories: 10,
      },
      {
        slug: `perm-store-two-${suffix}`,
        name: 'Original Two',
        owner_user_id: created.userIds[1],
        plan: 'free',
        status: 'active',
      },
    ]
    for (const row of rows) {
      const { data, error } = await admin.from('stores').insert(row).select('id').single()
      assert(!error, `insert store: ${error?.message}`)
      created.storeIds.push(data.id)
    }
    storeOneId = created.storeIds[0]
    storeTwoId = created.storeIds[1]

    // Sign in normally with the created credentials to obtain real seller JWTs.
    const sellerOneClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const sellerTwoClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const signInOne = await sellerOneClient.auth.signInWithPassword({
      email: sellerOneEmail,
      password,
    })
    assert(!signInOne.error, `seller one sign-in: ${signInOne.error?.message}`)
    const signInTwo = await sellerTwoClient.auth.signInWithPassword({
      email: sellerTwoEmail,
      password,
    })
    assert(!signInTwo.error, `seller two sign-in: ${signInTwo.error?.message}`)
    sellerOne = sellerOneClient
    sellerTwo = sellerTwoClient
    return `stores ${storeOneId}, ${storeTwoId}`
  })

  await check('seller can read their own store', async () => {
    const { data, error } = await sellerOne
      .from('stores')
      .select('id, name, plan, status')
      .eq('id', storeOneId)
      .single()
    assert(!error, error?.message)
    assert(data.name === 'Original One', 'unexpected store name')
    assert(data.plan === 'starter', 'unexpected store plan')
  })

  await check('seller can save the exact Settings form column set', async () => {
    const before = await admin
      .from('stores')
      .select('updated_at')
      .eq('id', storeOneId)
      .single()
    assert(!before.error, before.error?.message)

    const { data, error } = await sellerOne
      .from('stores')
      .update(allowedSettings)
      .eq('id', storeOneId)
      .select('*')
      .single()
    assert(!error, error?.message)
    for (const [column, value] of Object.entries(allowedSettings)) {
      assert(data[column] === value, `${column}: expected ${value}, got ${data[column]}`)
    }
    assert(
      new Date(data.updated_at).getTime() >= new Date(before.data.updated_at).getTime(),
      'updated_at was not refreshed',
    )
  })

  await check('second seller can update their own store settings', async () => {
    const { data, error } = await sellerTwo
      .from('stores')
      .update({ name: 'Updated Two' })
      .eq('id', storeTwoId)
      .select('name')
      .single()
    assert(!error, error?.message)
    assert(data.name === 'Updated Two', 'second seller update failed')
  })

  for (const [label, payload] of Object.entries(privilegedPayloads)) {
    if (label === 'owner_user_id') continue // tested separately with a real UUID
    await check(`seller cannot update privileged ${label}`, async () => {
      const result = await sellerOne
        .from('stores')
        .update(payload)
        .eq('id', storeOneId)
        .select('id')
      assertPermissionDenied(result, label)
    })
  }

  await check('seller cannot transfer store ownership', async () => {
    const result = await sellerOne
      .from('stores')
      .update({ owner_user_id: created.userIds[1] })
      .eq('id', storeOneId)
      .select('id')
    assertPermissionDenied(result, 'owner_user_id')
  })

  await check('mixed allowed + privileged payload is rejected atomically', async () => {
    const result = await sellerOne
      .from('stores')
      .update({ name: 'Should Not Save', plan: 'pro' })
      .eq('id', storeOneId)
      .select('id')
    assertPermissionDenied(result, 'mixed payload')

    const { data, error } = await admin
      .from('stores')
      .select('name, plan')
      .eq('id', storeOneId)
      .single()
    assert(!error, error?.message)
    assert(data.name === allowedSettings.name, 'allowed column changed on rejection')
    assert(data.plan === 'starter', 'plan changed on rejection')
  })

  await check('seller cannot insert or delete stores', async () => {
    const insert = await sellerOne
      .from('stores')
      .insert({ slug: `seller-insert-${suffix}`, name: 'Unauthorized' })
      .select('id')
    assertPermissionDenied(insert, 'seller insert')

    const del = await sellerOne.from('stores').delete().eq('id', storeOneId).select('id')
    assertPermissionDenied(del, 'seller delete')
  })

  await check('seller cannot update another seller store settings', async () => {
    const { data, error } = await sellerOne
      .from('stores')
      .update({ name: 'Hijacked Two' })
      .eq('id', storeTwoId)
      .select('id')
    assert(!error, error?.message)
    assert(!data || data.length === 0, 'seller updated another store')

    const { data: other } = await admin
      .from('stores')
      .select('name')
      .eq('id', storeTwoId)
      .single()
    assert(other.name === 'Updated Two', 'another store was modified')
  })

  await check('anon can read active stores but cannot mutate them', async () => {
    const read = await anon
      .from('stores')
      .select('id, name')
      .eq('id', storeOneId)
      .single()
    assert(!read.error, read.error?.message)

    assertPermissionDenied(
      await anon.from('stores').update({ name: 'Anon' }).eq('id', storeOneId).select('id'),
      'anon update',
    )
    assertPermissionDenied(
      await anon
        .from('stores')
        .insert({ slug: `anon-insert-${suffix}`, name: 'Anon' })
        .select('id'),
      'anon insert',
    )
    assertPermissionDenied(
      await anon.from('stores').delete().eq('id', storeOneId).select('id'),
      'anon delete',
    )
  })

  await check('service_role retains full store administration', async () => {
    const { data, error } = await admin
      .from('stores')
      .update({ plan: 'pro', max_products: 60, status: 'active' })
      .eq('id', storeOneId)
      .select('plan, max_products')
      .single()
    assert(!error, error?.message)
    assert(data.plan === 'pro' && data.max_products === 60, 'service_role update failed')
  })
}

try {
  await main()
} finally {
  await cleanup()
}

console.log(`\n${results.length - failures}/${results.length} checks passed.`)
if (failures > 0) process.exit(1)
