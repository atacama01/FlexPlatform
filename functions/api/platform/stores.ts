import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { deletePagesDomain, verifyPagesDomainDetached } from '../../_lib/cloudflare'
import { displayStoreName } from '../../_lib/brand'
import type { Env } from '../../_lib/types'

// MVP pricing: Free 0 DA, Starter 1000 DA, Pro 1900 DA per month.
const PLAN_LIMITS = {
  free: { max_products: 10, max_orders_per_month: 30, max_images: 20, max_categories: 5, customer_emails_enabled: false },
  starter: { max_products: 20, max_orders_per_month: 100, max_images: 40, max_categories: 10, customer_emails_enabled: false },
  pro: { max_products: 60, max_orders_per_month: 400, max_images: 120, max_categories: 30, customer_emails_enabled: true },
} as const

type Plan = keyof typeof PLAN_LIMITS

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function fail(code: string, message: string, status: number): Response {
  return json({ error: { code, message } }, status)
}

async function requireAdmin(
  request: Request,
  admin: SupabaseClient,
): Promise<{ ok: true } | { ok: false; response: Response }> {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
  if (!token) return { ok: false, response: fail('UNAUTHORISED', 'Sign in as a super admin.', 401) }

  const { data: authData, error: authError } = await admin.auth.getUser(token)
  if (authError || !authData.user) {
    return { ok: false, response: fail('UNAUTHORISED', 'Your session has expired.', 401) }
  }

  const { data: profile } = await admin
    .from('profiles')
    .select('role')
    .eq('id', authData.user.id)
    .maybeSingle()
  if (profile?.role !== 'super_admin') {
    return { ok: false, response: fail('FORBIDDEN', 'This action is restricted to platform admins.', 403) }
  }
  return { ok: true }
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null
}

function isLocalReadOnly(env: Env): boolean {
  return env.LOCAL_READ_ONLY?.trim().toLowerCase() === 'true'
}

function presentPlatformStore<T extends { slug?: string | null; name?: string | null }>(
  env: Env,
  store: T,
): T {
  return { ...store, name: displayStoreName(env, store) }
}

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return fail('SERVER_NOT_CONFIGURED', 'Platform controls are not configured.', 503)
  }

  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  })

  if (request.method === 'POST' || request.method === 'PATCH') {
    if (isLocalReadOnly(env)) {
      return fail('LOCAL_READ_ONLY', 'Platform write actions are disabled in local read-only mode.', 403)
    }
  }

  const authorised = await requireAdmin(request, admin)
  if (!authorised.ok) return authorised.response

  if (request.method === 'GET') {
    const { data: stores, error } = await admin
      .from('stores')
      .select('id, slug, name, plan, status, owner_user_id, created_at, max_products, max_orders_per_month, max_images, max_categories, customer_emails_enabled, remove_branding')
      .order('created_at', { ascending: true })
    if (error) return fail('LOAD_FAILED', error.message, 500)

    const monthStart = new Date()
    monthStart.setUTCDate(1)
    monthStart.setUTCHours(0, 0, 0, 0)

    const rows = await Promise.all((stores || []).map(async (store) => {
      const [{ count: products }, { count: orders }, { data: owner }] = await Promise.all([
        admin.from('products').select('id', { count: 'exact', head: true }).eq('store_id', store.id),
        admin.from('orders').select('id', { count: 'exact', head: true })
          .eq('store_id', store.id).gte('created_at', monthStart.toISOString()),
        store.owner_user_id
          ? admin.from('profiles').select('full_name').eq('id', store.owner_user_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ])
      return presentPlatformStore(env, {
        ...store,
        owner_name: owner?.full_name ?? null,
        products: products ?? 0,
        orders_this_month: orders ?? 0,
      })
    }))

    const { data: platformState } = await admin.from('platform_state').select('paused, paused_message').eq('id', true).maybeSingle()
    return json({ stores: rows, platform: platformState ?? { paused: false, paused_message: '' } })
  }

  if (request.method === 'POST') {
    let body: Record<string, unknown>
    try {
      body = await request.json() as Record<string, unknown>
    } catch {
      return fail('INVALID_JSON', 'The request body must be valid JSON.', 400)
    }

    const fullName = cleanText(body.fullName, 120)
    const email = cleanText(body.email, 254)?.toLowerCase() ?? null
    const password = typeof body.password === 'string' ? body.password : null
    const storeName = cleanText(body.storeName, 120)
    const slug = cleanText(body.slug, 60)?.toLowerCase() ?? null
    const plan: Plan = (typeof body.plan === 'string' && body.plan in PLAN_LIMITS
      ? body.plan
      : 'free') as Plan

    if (!fullName || !email || !storeName || !slug || !password || password.length < 8) {
      return fail('VALIDATION_ERROR', 'Provide a name, email, password (8+ characters), store name and store URL.', 400)
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return fail('VALIDATION_ERROR', 'The store URL may contain lowercase letters, numbers and hyphens.', 400)
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return fail('VALIDATION_ERROR', 'Enter a valid seller email address.', 400)
    }

    const { data: existing } = await admin.from('stores').select('id').eq('slug', slug).maybeSingle()
    if (existing) return fail('SLUG_TAKEN', 'That store URL is already in use.', 409)

    const { data: created, error: userError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    })
    if (userError || !created.user) {
      return fail('ACCOUNT_FAILED', userError?.message || 'The seller account could not be created.', 400)
    }

    const { data: store, error: storeError } = await admin.from('stores').insert({
      slug,
      name: storeName,
      owner_user_id: created.user.id,
      plan,
      status: 'active',
      ...PLAN_LIMITS[plan],
    }).select('id, slug, name, plan, status, owner_user_id').single()

    if (storeError || !store) {
      await admin.auth.admin.deleteUser(created.user.id)
      return fail('STORE_FAILED', storeError?.message || 'The store could not be created.', 500)
    }

    const { error: profileError } = await admin.from('profiles').upsert({
      id: created.user.id,
      full_name: fullName,
      is_seller: true,
      role: 'seller',
      store_id: store.id,
    })
    if (profileError) {
      await admin.from('stores').delete().eq('id', store.id)
      await admin.auth.admin.deleteUser(created.user.id)
      return fail('PROFILE_FAILED', profileError.message, 500)
    }

    return json({ store: presentPlatformStore(env, store), login: { email, temporaryPassword: password } }, 201)
  }

  if (request.method === 'PATCH') {
    let body: Record<string, unknown>
    try {
      body = await request.json() as Record<string, unknown>
    } catch {
      return fail('INVALID_JSON', 'The request body must be valid JSON.', 400)
    }
    const storeId = cleanText(body.storeId, 60)
    if (!storeId) return fail('VALIDATION_ERROR', 'A store is required.', 400)

    const update: Record<string, unknown> = {}
    if (typeof body.plan === 'string' && body.plan in PLAN_LIMITS) {
      const plan = body.plan as Plan
      update.plan = plan
      Object.assign(update, PLAN_LIMITS[plan])
    }
    if (body.status === 'active' || body.status === 'suspended') update.status = body.status
    if (typeof body.removeBranding === 'boolean') update.remove_branding = body.removeBranding

    if (Object.keys(update).length === 0) {
      return fail('VALIDATION_ERROR', 'No changes were supplied.', 400)
    }

    // Downgrade to Free must detach any custom domain before removing the DB
    // mapping. If Cloudflare cleanup fails, the mapping is kept as
    // cleanup_failed and the store plan is NOT downgraded.
    if (update.plan === 'free') {
      const { data: domain } = await admin
        .from('store_domains')
        .select('id, hostname, status')
        .eq('store_id', storeId)
        .maybeSingle()

      if (domain?.hostname && domain.status !== 'cleanup_failed') {
        try {
          await deletePagesDomain(env, domain.hostname)
          await verifyPagesDomainDetached(env, domain.hostname)
          await admin.from('store_domains').delete().eq('id', domain.id)
        } catch (error) {
          const detail = error instanceof Error ? error.message : 'Cloudflare request failed.'
          await admin
            .from('store_domains')
            .update({
              status: 'cleanup_failed',
              last_error: detail,
              cleanup_failed_at: new Date().toISOString(),
            })
            .eq('id', domain.id)
          return fail(
            'DOMAIN_CLEANUP_REQUIRED',
            'The store was not downgraded because its custom domain could not be removed from Cloudflare. Retry domain cleanup, then downgrade again.',
            502,
          )
        }
      } else if (domain?.status === 'cleanup_failed') {
        return fail(
          'DOMAIN_CLEANUP_REQUIRED',
          'Remove or retry cleanup for the store custom domain before downgrading to Free.',
          409,
        )
      }
    }

    const { data: store, error } = await admin.from('stores')
      .update(update).eq('id', storeId)
      .select('id, slug, name, plan, status, max_products, max_orders_per_month, max_images, max_categories, customer_emails_enabled, remove_branding')
      .maybeSingle()
    if (error) return fail('UPDATE_FAILED', error.message, 500)
    if (!store) return fail('NOT_FOUND', 'The store was not found.', 404)
    return json({ store: presentPlatformStore(env, store) })
  }

  return fail('METHOD_NOT_ALLOWED', 'Use GET, POST or PATCH.', 405)
}
