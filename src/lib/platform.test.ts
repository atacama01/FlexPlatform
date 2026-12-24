import { afterEach, describe, expect, it, vi } from 'vitest'

const { getSessionMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
}))

vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: getSessionMock } },
}))

import { fetchPlatform, createSellerStore, updatePlatformStore } from './platform'

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('platform client', () => {
  it('sends auth and parses successful JSON responses', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token-123' } } })
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      stores: [{ id: 's1', slug: 'flex-store', name: 'Fyndora' }],
      platform: { paused: false, paused_message: '' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchPlatform()

    expect(fetchMock).toHaveBeenCalledWith('/api/platform/stores', expect.objectContaining({
      method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-123' },
      body: undefined,
      signal: expect.any(AbortSignal),
    }))
    expect(result.stores?.[0]?.name).toBe('Fyndora')
  })

  it('settles with a clear error when the Functions server never responds', async () => {
    vi.useFakeTimers()
    try {
      getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token-123' } } })
      vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'))
        })
      })))

      const pending = expect(fetchPlatform()).rejects.toThrow('Could not reach the platform API')
      await vi.advanceTimersByTimeAsync(15000)
      await pending
    } finally {
      vi.useRealTimers()
    }
  })

  it('accepts an empty store list with platform state', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token-123' } } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      stores: [],
      platform: { paused: false, paused_message: '' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))

    await expect(fetchPlatform()).resolves.toMatchObject({ stores: [], platform: { paused: false } })
  })

  it('surfaces authentication failures from the API', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token-123' } } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'FORBIDDEN', message: 'This action is restricted to platform admins.' },
    }), { status: 403, headers: { 'Content-Type': 'application/json' } })))

    await expect(fetchPlatform()).rejects.toThrow('This action is restricted to platform admins.')
  })

  it('does not treat a malformed 200 payload as a store list', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token-123' } } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not json', { status: 200, headers: { 'Content-Type': 'text/html' } })))

    await expect(fetchPlatform()).resolves.toEqual({})
  })

  it('preserves meaningful server JSON errors', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token-123' } } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'UNAUTHORISED', message: 'Your session has expired.' },
    }), { status: 401, headers: { 'Content-Type': 'application/json' } })))

    await expect(fetchPlatform()).rejects.toThrow('Your session has expired.')
  })

  it('returns a clear message for empty 502 responses', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token-123' } } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502, headers: { 'Content-Type': 'text/plain' } })))

    await expect(fetchPlatform()).rejects.toThrow('Could not reach the platform API')
  })

  it('handles non-JSON HTML error responses safely', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token-123' } } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })))

    await expect(fetchPlatform()).rejects.toThrow('Could not reach the platform API')
  })

  it('reports network connection failures clearly', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token-123' } } })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(updatePlatformStore({ storeId: 's1', status: 'suspended' })).rejects.toThrow('Could not reach the platform API')
  })

  it('does not send write requests without a session', async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(createSellerStore({
      fullName: 'A', email: 'a@a.com', password: 'password123', storeName: 'S', slug: 's', plan: 'free',
    })).rejects.toThrow('session has expired')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
