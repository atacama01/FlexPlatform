import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../../functions/_lib/types'

interface StoreRow {
  id: string
  slug: string
  name: string
  plan: string
  status: string
  owner_user_id: string | null
  created_at: string
  max_products: number
  max_orders_per_month: number
  max_images: number
  max_categories: number
  customer_emails_enabled: boolean
  remove_branding: boolean
}

function makeAdmin(stores: StoreRow[]) {
  const storesApi = {
    select: vi.fn(() => storesApi),
    order: vi.fn(async () => ({ data: stores, error: null })),
    update: vi.fn(() => storesApi),
    eq: vi.fn(() => storesApi),
    maybeSingle: vi.fn(async () => ({ data: stores[0] ?? null, error: null })),
  }
  const profilesApi = {
    select: vi.fn(() => profilesApi),
    eq: vi.fn(() => profilesApi),
    maybeSingle: vi.fn(async () => ({ data: { role: 'super_admin', full_name: 'Admin' }, error: null })),
  }
  const productsApi = {
    select: vi.fn(() => productsApi),
    eq: vi.fn(async () => ({ count: 1 })),
  }
  const ordersApi = {
    select: vi.fn(() => ordersApi),
    eq: vi.fn(() => ordersApi),
    gte: vi.fn(async () => ({ count: 2 })),
  }
  const platformStateApi = {
    select: vi.fn(() => platformStateApi),
    eq: vi.fn(() => platformStateApi),
    maybeSingle: vi.fn(async () => ({ data: { paused: false, paused_message: '' }, error: null })),
  }

  return {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: 'admin-1' } }, error: null })),
      admin: { createUser: vi.fn(), deleteUser: vi.fn() },
    },
    from: vi.fn((table: string) => {
      if (table === 'stores') return storesApi
      if (table === 'profiles') return profilesApi
      if (table === 'products') return productsApi
      if (table === 'orders') return ordersApi
      if (table === 'platform_state') return platformStateApi
      throw new Error(`Unexpected table ${table}`)
    }),
  }
}

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({ createClient: createClientMock }))

const { onRequest } = await import('../../functions/api/platform/stores')

afterEach(() => {
  vi.clearAllMocks()
})

function makeRequest(method: string, body?: unknown) {
  return new Request('https://fyndora.pages.dev/api/platform/stores', {
    method,
    headers: {
      Authorization: 'Bearer test-token',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
}

const baseEnv: Env = {
  SUPABASE_URL: 'https://supabase.test',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  BRAND_NAME: 'Fyndora',
  DEPLOYMENT_TARGET: 'fyndora',
}

describe('platform stores API', () => {
  it('returns default-store Fyndora presentation name on GET without mutating data source', async () => {
    const stores: StoreRow[] = [
      {
        id: 's1', slug: 'flex-store', name: 'Flex Store', plan: 'pro', status: 'active', owner_user_id: 'u1', created_at: '2026-01-01T00:00:00Z',
        max_products: 60, max_orders_per_month: 400, max_images: 120, max_categories: 30, customer_emails_enabled: true, remove_branding: false,
      },
      {
        id: 's2', slug: 'seller-shop', name: 'Seller Shop', plan: 'free', status: 'active', owner_user_id: 'u2', created_at: '2026-01-02T00:00:00Z',
        max_products: 10, max_orders_per_month: 30, max_images: 20, max_categories: 5, customer_emails_enabled: false, remove_branding: false,
      },
    ]
    const admin = makeAdmin(stores)
    createClientMock.mockReturnValue(admin)

    const response = await onRequest({ request: makeRequest('GET'), env: baseEnv } as unknown as Parameters<typeof onRequest>[0])
    expect(response.status).toBe(200)
    const payload = await response.json() as { stores: Array<{ slug: string; name: string }> }
    expect(payload.stores.find((s) => s.slug === 'flex-store')?.name).toBe('Fyndora')
    expect(payload.stores.find((s) => s.slug === 'seller-shop')?.name).toBe('Seller Shop')
    // Source object was not mutated.
    expect(stores[0].name).toBe('Flex Store')
  })

  it('returns presented default-store name on PATCH response', async () => {
    const store = {
      id: 's1', slug: 'flex-store', name: 'Flex Store', plan: 'starter', status: 'active',
      max_products: 20, max_orders_per_month: 100, max_images: 40, max_categories: 10, customer_emails_enabled: false, remove_branding: false,
    }
    const storesApi = {
      select: vi.fn(() => storesApi),
      order: vi.fn(async () => ({ data: [store], error: null })),
      update: vi.fn(() => storesApi),
      eq: vi.fn(() => storesApi),
      maybeSingle: vi.fn(async () => ({ data: store, error: null })),
    }
    const admin = {
      auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'admin-1' } }, error: null })), admin: {} },
      from: vi.fn((table: string) => {
        if (table === 'profiles') return { select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: vi.fn(async () => ({ data: { role: 'super_admin' } })) })) })) }
        if (table === 'stores') return storesApi
        throw new Error(`Unexpected table ${table}`)
      }),
    }
    createClientMock.mockReturnValue(admin)

    const response = await onRequest({
      request: makeRequest('PATCH', { storeId: 's1', status: 'suspended' }),
      env: baseEnv,
    } as unknown as Parameters<typeof onRequest>[0])
    expect(response.status).toBe(200)
    const payload = await response.json() as { store: { slug: string; name: string } }
    expect(payload.store.name).toBe('Fyndora')
    expect(payload.store.slug).toBe('flex-store')
  })

  it('blocks POST in local read-only mode', async () => {
    const admin = makeAdmin([])
    createClientMock.mockReturnValue(admin)
    const response = await onRequest({
      request: makeRequest('POST', { fullName: 'A', email: 'a@a.com', password: 'password123', storeName: 'S', slug: 's' }),
      env: { ...baseEnv, LOCAL_READ_ONLY: 'true' },
    } as unknown as Parameters<typeof onRequest>[0])
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ error: { code: 'LOCAL_READ_ONLY' } })
  })

  it('blocks PATCH in local read-only mode', async () => {
    const admin = makeAdmin([])
    createClientMock.mockReturnValue(admin)
    const response = await onRequest({
      request: makeRequest('PATCH', { storeId: 's1', status: 'suspended' }),
      env: { ...baseEnv, LOCAL_READ_ONLY: 'true' },
    } as unknown as Parameters<typeof onRequest>[0])
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ error: { code: 'LOCAL_READ_ONLY' } })
  })

  it('allows GET in local read-only mode', async () => {
    const admin = makeAdmin([])
    createClientMock.mockReturnValue(admin)
    const response = await onRequest({ request: makeRequest('GET'), env: { ...baseEnv, LOCAL_READ_ONLY: 'true' } } as unknown as Parameters<typeof onRequest>[0])
    expect(response.status).toBe(200)
  })
})
