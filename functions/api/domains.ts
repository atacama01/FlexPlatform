import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import {
  addPagesDomain,
  CloudflareApiError,
  deletePagesDomain,
  getPagesDomain,
  verifyPagesDomainDetached,
} from '../_lib/cloudflare'
import {
  canRetryDomainCleanup,
  isDomainActive,
  isDomainPlanAllowed,
  validateCustomHostname,
  type DomainState,
  type StorePlan,
} from '../_lib/domain'
import { domainManagementDisabledMessage, isDomainManagementEnabled } from '../_lib/deployment'
import type { Env } from '../_lib/types'

interface DomainRow {
  id: string
  store_id: string
  hostname: string
  status: string
  txt_name: string | null
  txt_value: string | null
  last_error: string | null
  attached_at: string | null
  activated_at: string | null
  cleanup_failed_at: string | null
}

interface StoreRow {
  id: string
  owner_user_id: string | null
  plan: StorePlan
  status: string
}

const MAX_BODY_BYTES = 8 * 1024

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

function presentDomain(row: DomainRow) {
  return {
    hostname: row.hostname,
    status: row.status as DomainState,
    txtName: row.txt_name,
    txtValue: row.txt_value,
    lastError: row.last_error,
    attachedAt: row.attached_at,
    activatedAt: row.activated_at,
    cleanupFailedAt: row.cleanup_failed_at,
  }
}

async function currentUser(
  request: Request,
  admin: SupabaseClient,
): Promise<{ id: string } | null> {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return null
  return { id: data.user.id }
}

function platformHost(env: Env, request: Request): string | undefined {
  const configured =
    env.CLOUDFLARE_PAGES_HOST?.trim() ||
    (env.SITE_URL ? new URL(env.SITE_URL).hostname : '')
  return configured || new URL(request.url).hostname
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const contentLength = Number(request.headers.get('Content-Length') || '0')
  if (contentLength > MAX_BODY_BYTES) {
    throw new DomainApiError('Request body is too large.', 'PAYLOAD_TOO_LARGE')
  }
  const raw = await request.text()
  if (!raw.trim()) return {}
  if (raw.length > MAX_BODY_BYTES) {
    throw new DomainApiError('Request body is too large.', 'PAYLOAD_TOO_LARGE')
  }
  const body: unknown = JSON.parse(raw)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new DomainApiError('Send a valid JSON object.', 'INVALID_REQUEST')
  }
  return body as Record<string, unknown>
}

class DomainApiError extends Error {
  code: string
  status: number

  constructor(message: string, code = 'DOMAIN_REQUEST_FAILED', status = 400) {
    super(message)
    this.name = 'DomainApiError'
    this.code = code
    this.status = status
  }
}

async function getOwnedDomain(
  admin: SupabaseClient,
  userId: string,
): Promise<{ domain: DomainRow | null; store: StoreRow | null }> {
  const { data: store } = await admin
    .from('stores')
    .select('id, owner_user_id, plan, status')
    .eq('owner_user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (!store) return { domain: null, store: null }

  const { data: domain } = await admin
    .from('store_domains')
    .select('*')
    .eq('store_id', (store as StoreRow).id)
    .maybeSingle()

  return { domain: (domain as DomainRow | null) ?? null, store: store as StoreRow }
}

async function ownedStore(
  admin: SupabaseClient,
  userId: string,
): Promise<StoreRow | null> {
  const { data: store } = await admin
    .from('stores')
    .select('id, owner_user_id, plan, status')
    .eq('owner_user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  return (store as StoreRow | null) ?? null
}

async function refreshStatus(
  admin: SupabaseClient,
  domain: DomainRow,
  env: Env,
): Promise<DomainRow> {
  if (domain.status === 'cleanup_failed' || isDomainActive(domain)) return domain
  try {
    const record = await getPagesDomain(env, domain.hostname)
    if (!record) return domain
    const patch: Record<string, unknown> = {}
    if (record.status === 'active' && !isDomainActive(domain)) {
      patch.status = 'active'
      patch.activated_at = new Date().toISOString()
      patch.last_error = null
    } else if (record.txtName || record.txtValue) {
      patch.txt_name = record.txtName ?? domain.txt_name
      patch.txt_value = record.txtValue ?? domain.txt_value
    }
    if (!Object.keys(patch).length) return domain
    const { data, error } = await admin
      .from('store_domains')
      .update(patch)
      .eq('id', domain.id)
      .select('*')
      .maybeSingle()
    if (error || !data) {
      console.error('[domains] could not save refreshed status', error?.message)
      return domain
    }
    return data as DomainRow
  } catch (error) {
    console.warn(
      '[domains] Cloudflare status refresh failed',
      error instanceof Error ? error.message : error,
    )
    return domain
  }
}

async function addDomain(
  request: Request,
  env: Env,
  admin: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const { domain: existing } = await getOwnedDomain(admin, userId)
  if (existing) {
    return fail('DOMAIN_EXISTS', 'Remove the current custom domain before adding another.', 409)
  }

  const store = await ownedStore(admin, userId)
  if (!store) return fail('STORE_NOT_FOUND', 'Create a store first.', 404)
  if (!isDomainPlanAllowed(store.plan)) {
    return fail('PLAN_REQUIRED', 'Custom domains require Starter or Pro.', 403)
  }

  // body is already parsed by the request handler.

  const validated = validateCustomHostname(body.hostname, platformHost(env, request))
  if (!validated.ok || !validated.hostname) {
    return fail(validated.code || 'INVALID_HOSTNAME', validated.message || 'Invalid hostname.', 400)
  }
  const hostname = validated.hostname

  let attached: Awaited<ReturnType<typeof addPagesDomain>>
  try {
    attached = await addPagesDomain(env, hostname)
  } catch (error) {
    const detail = error instanceof CloudflareApiError ? error.message : 'Cloudflare request failed.'
    console.error('[domains] attach failed', detail)
    return fail('CLOUDFLARE_ATTACH_FAILED', detail, 502)
  }

  const { data: saved, error: saveError } = await admin
    .from('store_domains')
    .insert({
      store_id: store.id,
      hostname,
      status: attached?.status === 'active' ? 'active' : 'pending_dns',
      txt_name: attached?.txtName ?? null,
      txt_value: attached?.txtValue ?? null,
      attached_at: new Date().toISOString(),
      activated_at: attached?.status === 'active' ? new Date().toISOString() : null,
      last_error: null,
    })
    .select('*')
    .maybeSingle()

  if (saveError || !saved) {
    await deletePagesDomain(env, hostname).catch((error: unknown) => {
      console.error(
        `[domains] rollback delete failed for ${hostname}`,
        error instanceof Error ? error.message : error,
      )
    })
    const duplicate =
      saveError?.code === '23505' || saveError?.message?.toLowerCase().includes('duplicate')
    return fail(
      duplicate ? 'DOMAIN_TAKEN' : 'SAVE_FAILED',
      duplicate
        ? 'This domain is already assigned to a store.'
        : 'The domain could not be saved. Please try again.',
      duplicate ? 409 : 500,
    )
  }

  return json({ domain: presentDomain(saved as DomainRow) }, 201)
}

async function removeDomain(
  env: Env,
  admin: SupabaseClient,
  userId: string,
): Promise<Response> {
  const { domain } = await getOwnedDomain(admin, userId)
  if (!domain) return json({ domain: null })

  try {
    await deletePagesDomain(env, domain.hostname)
    await verifyPagesDomainDetached(env, domain.hostname)
    const { error } = await admin.from('store_domains').delete().eq('id', domain.id)
    if (error) {
      console.error('[domains] delete row failed', error.message)
      return fail('SAVE_FAILED', 'The domain was removed from Cloudflare but could not be saved.', 500)
    }
    return json({ domain: null })
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Cloudflare request failed.'
    const timestamp = new Date().toISOString()
    await admin
      .from('store_domains')
      .update({
        status: 'cleanup_failed',
        last_error: detail,
        cleanup_failed_at: timestamp,
      })
      .eq('id', domain.id)
    console.error(`[domains] detach failed for ${domain.hostname}`, detail)
    return fail(
      'CLEANUP_FAILED',
      'The domain could not be removed from Cloudflare. Try again; the storefront will not use it until cleanup succeeds.',
      502,
    )
  }
}

async function retryCleanup(
  env: Env,
  admin: SupabaseClient,
  userId: string,
): Promise<Response> {
  const { domain } = await getOwnedDomain(admin, userId)
  if (!domain || !canRetryDomainCleanup(domain)) {
    return fail('NO_CLEANUP', 'There is no cleanup to retry.', 409)
  }
  return removeDomain(env, admin, userId)
}

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  if (!isDomainManagementEnabled(env)) {
    return fail('DOMAIN_MANAGEMENT_DISABLED', domainManagementDisabledMessage(env), 503)
  }
  if (request.method !== 'GET' && request.method !== 'POST' && request.method !== 'DELETE') {
    return fail('METHOD_NOT_ALLOWED', 'Use GET, POST or DELETE.', 405)
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return fail('SERVER_NOT_CONFIGURED', 'Custom domains are not configured.', 503)
  }

  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  })
  const user = await currentUser(request, admin)
  if (!user) return fail('UNAUTHORISED', 'Sign in to manage a custom domain.', 401)

  try {
    if (request.method === 'GET') {
      const current = await getOwnedDomain(admin, user.id)
      const domain = current.domain ? await refreshStatus(admin, current.domain, env) : null
      return json({ domain: domain ? presentDomain(domain) : null })
    }
    if (request.method === 'POST') {
      let body: Record<string, unknown> = {}
      try {
        body = await readBody(request)
      } catch (error) {
        if (error instanceof DomainApiError) return fail(error.code, error.message, error.status)
        return fail('INVALID_JSON', 'The request body must be valid JSON.', 400)
      }
      const action = typeof body.action === 'string' ? body.action : 'add'
      if (action === 'cleanup') return retryCleanup(env, admin, user.id)
      if (action !== 'add') return fail('INVALID_ACTION', 'Unknown domain action.', 400)
      return addDomain(request, env, admin, user.id, body)
    }
    return removeDomain(env, admin, user.id)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The request failed.'
    const status = error instanceof CloudflareApiError ? error.status : 500
    return fail('DOMAIN_REQUEST_FAILED', message, status >= 400 && status < 600 ? status : 500)
  }
}
