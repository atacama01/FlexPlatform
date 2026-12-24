import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../../functions/_lib/types'

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}))

vi.mock('@supabase/supabase-js', () => ({ createClient: createClientMock }))

const { onRequest } = await import('../../functions/api/domains')

afterEach(() => {
  vi.clearAllMocks()
})

describe('domains API deployment guard', () => {
  it('rejects all methods on Fyndora before any Supabase or Cloudflare work', async () => {
    const env: Env = {
      SUPABASE_URL: 'https://supabase.test',
      SUPABASE_SERVICE_ROLE_KEY: 'service-key',
      SITE_URL: 'https://fyndora.pages.dev',
      BRAND_NAME: 'Fyndora',
      DEPLOYMENT_TARGET: 'fyndora',
      CUSTOM_DOMAIN_MANAGEMENT_ENABLED: 'true',
      CLOUDFLARE_API_TOKEN: 'cf-token',
      CLOUDFLARE_ACCOUNT_ID: 'cf-account',
      CLOUDFLARE_PAGES_PROJECT: 'fyndora',
    }

    for (const [method, body] of [
      ['GET', undefined],
      ['POST', JSON.stringify({ hostname: 'shop.example.com' })],
      ['DELETE', undefined],
    ]) {
      const response = await onRequest({
        request: new Request('https://fyndora.pages.dev/api/domains', {
          method,
          headers: {
            Authorization: 'Bearer test-token',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body,
        }),
        env,
        params: {},
        waitUntil: () => {},
        next: () => new Response('not used'),
        functionPath: '/api/domains',
        passThroughOnException: () => {},
        data: {},
      } as unknown as Parameters<typeof onRequest>[0])

      expect(response.status).toBe(503)
      const payload = (await response.json()) as { error: { code: string; message: string } }
      expect(payload.error.code).toBe('DOMAIN_MANAGEMENT_DISABLED')
      expect(payload.error.message).not.toContain('Flex Store')
    }

    expect(createClientMock).not.toHaveBeenCalled()
  })
})
