import { afterEach, describe, expect, it, vi } from 'vitest'
import { displayStoreName, getBrandName, isFyndoraBrand } from '../../functions/_lib/brand'
import {
  domainManagementDisabledMessage,
  isDomainManagementEnabled,
} from '../../functions/_lib/deployment'
import type { Env } from '../../functions/_lib/types'

describe('server brand and deployment guards', () => {
  it('defaults to Flex Store and keeps domain management enabled', () => {
    const env: Env = {}
    expect(getBrandName(env)).toBe('Flex Store')
    expect(isFyndoraBrand(env)).toBe(false)
    expect(isDomainManagementEnabled(env)).toBe(true)
  })

  it('uses Fyndora brand and always fails closed for domain management', () => {
    const env: Env = {
      BRAND_NAME: 'Fyndora',
      DEPLOYMENT_TARGET: 'fyndora',
      CUSTOM_DOMAIN_MANAGEMENT_ENABLED: 'true',
      CLOUDFLARE_API_TOKEN: 'token',
      CLOUDFLARE_ACCOUNT_ID: 'account',
      CLOUDFLARE_PAGES_PROJECT: 'fyndora',
    }
    expect(isFyndoraBrand(env)).toBe(true)
    expect(isDomainManagementEnabled(env)).toBe(false)
    expect(domainManagementDisabledMessage(env)).not.toContain('Flex Store')
  })

  it('allows domain management only when the transition host explicitly opts in', () => {
    const enabled: Env = {
      BRAND_NAME: 'Fyndora',
      DEPLOYMENT_TARGET: 'flexstore-transition',
      CUSTOM_DOMAIN_MANAGEMENT_ENABLED: 'true',
    }
    const missingOptIn: Env = {
      BRAND_NAME: 'Fyndora',
      DEPLOYMENT_TARGET: 'flexstore-transition',
    }
    expect(isDomainManagementEnabled(enabled)).toBe(true)
    expect(isDomainManagementEnabled(missingOptIn)).toBe(false)
  })

  it('overrides only the legacy default store display name on Fyndora', () => {
    const env: Env = { BRAND_NAME: 'Fyndora', DEPLOYMENT_TARGET: 'fyndora' }
    expect(displayStoreName(env, { slug: 'flex-store', name: 'Flex Store' })).toBe('Fyndora')
    expect(displayStoreName(env, { slug: 'flex-store', name: '' })).toBe('Fyndora')
    expect(displayStoreName(env, { slug: 'other-shop', name: 'Flex Store Goods' })).toBe(
      'Flex Store Goods',
    )
    expect(displayStoreName({}, { slug: 'flex-store', name: 'Flex Store' })).toBe('Flex Store')
  })
})

describe('Cloudflare wrapper fail-closed protection', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('refuses Cloudflare API calls on Fyndora even with credentials present', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { addPagesDomain } = await import('../../functions/_lib/cloudflare')

    await expect(
      addPagesDomain(
        {
          BRAND_NAME: 'Fyndora',
          DEPLOYMENT_TARGET: 'fyndora',
          CLOUDFLARE_API_TOKEN: 'token',
          CLOUDFLARE_ACCOUNT_ID: 'account',
          CLOUDFLARE_PAGES_PROJECT: 'fyndora',
        },
        'shop.example.com',
      ),
    ).rejects.toMatchObject({ status: 503, code: 'CUSTOM_DOMAIN_MANAGEMENT_DISABLED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
