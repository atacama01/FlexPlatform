import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../../functions/_lib/types'

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}))

vi.mock('@supabase/supabase-js', () => ({ createClient: createClientMock }))

const { onRequest } = await import('../../functions/api/domains')

const env: Env = {
  SUPABASE_URL: 'https://supabase.test',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  SITE_URL: 'https://flexstore-ivn.pages.dev',
  CLOUDFLARE_PAGES_HOST: 'flexstore-ivn.pages.dev',
  CLOUDFLARE_API_TOKEN: 'cf-token',
  CLOUDFLARE_ACCOUNT_ID: 'cf-account',
  CLOUDFLARE_PAGES_PROJECT: 'flexstore',
  CLOUDFLARE_API_BASE: 'https://cf.test/client/v4',
}

type QueryOperation = 'select' | 'insert' | 'update' | 'delete'

interface QueryState {
  table: string
  operation: QueryOperation
  filters: Record<string, unknown>
  payload?: Record<string, unknown>
  select?: string
}

interface FakeDbOptions {
  userId: string
  ownerId: string
  store?: Record<string, unknown> | null
  domain?: Record<string, unknown> | null
  insertResult?: { data?: unknown; error?: unknown }
  updateResult?: { data?: unknown; error?: unknown }
  deleteResult?: { data?: unknown; error?: unknown }
}

class FakeQuery {
  state: QueryState
  calls: QueryState[]
  resolveQuery: (state: QueryState) => { data?: unknown; error?: unknown }

  constructor(
    table: string,
    calls: QueryState[],
    resolveQuery: (state: QueryState) => { data?: unknown; error?: unknown },
  ) {
    this.state = { table, operation: 'select', filters: {} }
    this.calls = calls
    this.resolveQuery = resolveQuery
  }

  select(value?: string) {
    this.state.select = value
    return this
  }

  insert(payload: Record<string, unknown>) {
    this.state.operation = 'insert'
    this.state.payload = payload
    return this
  }

  update(payload: Record<string, unknown>) {
    this.state.operation = 'update'
    this.state.payload = payload
    return this
  }

  delete() {
    this.state.operation = 'delete'
    return this
  }

  eq(column: string, value: unknown) {
    this.state.filters[column] = value
    return this
  }

  order() {
    return this
  }

  limit() {
    return this
  }

  maybeSingle() {
    return this.resolve()
  }

  single() {
    return this.resolve()
  }

  then(onfulfilled?: (value: unknown) => unknown, onrejected?: (reason: unknown) => unknown) {
    return this.resolve().then(onfulfilled, onrejected)
  }

  private resolve() {
    const snapshot = { ...this.state, filters: { ...this.state.filters } }
    this.calls.push(snapshot)
    return Promise.resolve(this.resolveQuery(snapshot))
  }
}

function createFakeDb(options: FakeDbOptions) {
  const calls: QueryState[] = []
  const store = options.store ?? null
  const domain = options.domain ?? null

  const resolveQuery = (state: QueryState) => {
    if (state.table === 'stores') {
      const visible = state.filters.owner_user_id === options.ownerId ? store : null
      return { data: visible, error: null }
    }
    if (state.table === 'store_domains') {
      if (state.operation === 'insert') {
        return options.insertResult ?? {
          data: { id: 'domain-new', ...state.payload },
          error: null,
        }
      }
      if (state.operation === 'update') {
        return options.updateResult ?? {
          data: { ...domain, ...state.payload },
          error: null,
        }
      }
      if (state.operation === 'delete') return options.deleteResult ?? { data: null, error: null }
      return { data: domain, error: null }
    }
    return { data: null, error: null }
  }

  const admin = {
    auth: {
      getUser: async (token: string) => ({
        data: { user: token === options.userId ? { id: token } : null },
        error: null,
      }),
    },
    from: (table: string) => new FakeQuery(table, calls, resolveQuery),
  }

  return { admin, calls }
}

function cfOk(result: unknown) {
  return new Response(JSON.stringify({ success: true, result }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function cfError(message: string, status: number) {
  return new Response(JSON.stringify({ success: false, errors: [{ message }] }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function request(method: string, token = 'u1', body?: unknown) {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return new Request('https://flexstore-ivn.pages.dev/api/domains', {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function invoke(method: string, token = 'u1', body?: unknown) {
  const response = await onRequest({ request: request(method, token, body), env } as never)
  return { response, body: (await response.json()) as Record<string, any> }
}

const store = {
  id: 'store-1',
  owner_user_id: 'u1',
  plan: 'pro',
  status: 'active',
}
const domain = {
  id: 'domain-1',
  store_id: 'store-1',
  hostname: 'shop.example.com',
  status: 'pending_dns',
  txt_name: null,
  txt_value: null,
  last_error: null,
  attached_at: '2026-01-01T00:00:00.000Z',
  activated_at: null,
  cleanup_failed_at: null,
}

describe('/api/domains', () => {
  beforeEach(() => {
    createClientMock.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('rejects a Free plan before calling Cloudflare', async () => {
    const db = createFakeDb({
      userId: 'u1',
      ownerId: 'u1',
      store: { ...store, plan: 'free' },
    })
    createClientMock.mockReturnValue(db.admin)
    const fetchMock = vi.spyOn(globalThis, 'fetch')

    const { response, body } = await invoke('POST', 'u1', { hostname: 'shop.example.com' })

    expect(response.status).toBe(403)
    expect(body.error.code).toBe('PLAN_REQUIRED')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(db.calls.some((call) => call.operation === 'insert')).toBe(false)
  })

  it('does not read another seller’s store or domain', async () => {
    const db = createFakeDb({ userId: 'u2', ownerId: 'u1', store, domain })
    createClientMock.mockReturnValue(db.admin)
    const fetchMock = vi.spyOn(globalThis, 'fetch')

    const { response, body } = await invoke('GET', 'u2')

    expect(response.status).toBe(200)
    expect(body.domain).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('activates a pending domain only after Cloudflare reports active', async () => {
    const db = createFakeDb({ userId: 'u1', ownerId: 'u1', store, domain })
    createClientMock.mockReturnValue(db.admin)
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      cfOk({ name: 'shop.example.com', status: 'active' }),
    )

    const { response, body } = await invoke('GET')

    expect(response.status).toBe(200)
    expect(body.domain.status).toBe('active')
    const update = db.calls.find((call) => call.operation === 'update')
    expect(update?.payload).toMatchObject({ status: 'active' })
  })

  it('does not report success when Cloudflare still has the domain after delete', async () => {
    const db = createFakeDb({ userId: 'u1', ownerId: 'u1', store, domain })
    createClientMock.mockReturnValue(db.admin)
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(cfOk({ name: 'shop.example.com', status: 'deactivated' }))
      .mockResolvedValueOnce(cfOk({ name: 'shop.example.com', status: 'active' }))

    const { response, body } = await invoke('DELETE')

    expect(response.status).toBe(502)
    expect(body.error.code).toBe('CLEANUP_FAILED')
    expect(db.calls.some((call) => call.operation === 'delete')).toBe(false)
    expect(db.calls.find((call) => call.operation === 'update')?.payload).toMatchObject({
      status: 'cleanup_failed',
    })
  })

  it('marks cleanup_failed when Cloudflare delete fails', async () => {
    const db = createFakeDb({ userId: 'u1', ownerId: 'u1', store, domain })
    createClientMock.mockReturnValue(db.admin)
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(cfError('Cloudflare is unavailable', 503))

    const { response, body } = await invoke('DELETE')

    expect(response.status).toBe(502)
    expect(body.error.code).toBe('CLEANUP_FAILED')
    expect(db.calls.some((call) => call.operation === 'delete')).toBe(false)
    expect(db.calls.find((call) => call.operation === 'update')?.payload).toMatchObject({
      status: 'cleanup_failed',
      last_error: 'Cloudflare is unavailable',
    })
  })

  it('leaves no mapping when Cloudflare attach fails', async () => {
    const db = createFakeDb({ userId: 'u1', ownerId: 'u1', store })
    createClientMock.mockReturnValue(db.admin)
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(cfError('Token is invalid', 401))

    const { response, body } = await invoke('POST', 'u1', { hostname: 'shop.example.com' })

    expect(response.status).toBe(502)
    expect(body.error.code).toBe('CLOUDFLARE_ATTACH_FAILED')
    expect(db.calls.some((call) => call.operation === 'insert')).toBe(false)
  })

  it('reports a taken hostname and rolls back the Cloudflare attachment', async () => {
    const db = createFakeDb({
      userId: 'u1',
      ownerId: 'u1',
      store,
      insertResult: { data: null, error: { code: '23505', message: 'duplicate key' } },
    })
    createClientMock.mockReturnValue(db.admin)
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(cfOk({ name: 'shop.example.com', status: 'pending' }))
      .mockResolvedValueOnce(cfOk({ name: 'shop.example.com', status: 'deactivated' }))

    const { response, body } = await invoke('POST', 'u1', { hostname: 'shop.example.com' })

    expect(response.status).toBe(409)
    expect(body.error.code).toBe('DOMAIN_TAKEN')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ method: 'DELETE' })
  })
})
