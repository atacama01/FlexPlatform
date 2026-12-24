import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const FYNDORA_ENV = {
  VITE_BRAND_NAME: 'Fyndora',
  VITE_BRAND_DESCRIPTION: 'Fyndora - a simple online store with local delivery across Algeria.',
  VITE_DEPLOYMENT_TARGET: 'fyndora',
  VITE_DOMAIN_MANAGEMENT_ENABLED: 'false',
}

function clearBrandEnv() {
  for (const key of [
    'VITE_BRAND_NAME',
    'VITE_BRAND_DESCRIPTION',
    'VITE_BRAND_LOGO',
    'VITE_SUPPORT_EMAIL',
    'VITE_UPGRADE_WHATSAPP',
    'VITE_DEPLOYMENT_TARGET',
    'VITE_DOMAIN_MANAGEMENT_ENABLED',
  ]) {
    vi.stubEnv(key, '')
  }
}

describe('default store presentation save safety', () => {
  beforeEach(() => {
    vi.resetModules()
    clearBrandEnv()
  })

  afterEach(() => {
    clearBrandEnv()
    vi.unstubAllEnvs()
  })

  it('does not persist Fyndora presentation name/description back to shared default store', async () => {
    for (const [key, value] of Object.entries(FYNDORA_ENV)) vi.stubEnv(key, value)
    const { resolveDefaultStoreSaveValues } = await import('./storePresentation')

    const result = resolveDefaultStoreSaveValues(
      { slug: 'flex-store', name: 'Fyndora' } as never,
      {
        storeName: 'Flex Store',
        settingsStoreName: 'Flex Store',
        settingsStoreDescription: 'Flex Store — a small, personal online store with simple local delivery across Algeria.',
      },
      'Fyndora',
      'Fyndora - a simple online store with local delivery across Algeria.',
    )

    expect(result.storeName).toBe('Flex Store')
    expect(result.storeDescription).toBe('Flex Store — a small, personal online store with simple local delivery across Algeria.')
  })

  it('keeps real seller edits when the name is intentionally changed', async () => {
    for (const [key, value] of Object.entries(FYNDORA_ENV)) vi.stubEnv(key, value)
    const { resolveDefaultStoreSaveValues } = await import('./storePresentation')

    const result = resolveDefaultStoreSaveValues(
      { slug: 'flex-store', name: 'Fyndora' } as never,
      { storeName: 'Flex Store', settingsStoreName: 'Flex Store', settingsStoreDescription: 'old' },
      'My New Name',
      'My new description',
    )

    expect(result).toEqual({ storeName: 'My New Name', storeDescription: 'My new description' })
  })

  it('never alters independent seller stores', async () => {
    for (const [key, value] of Object.entries(FYNDORA_ENV)) vi.stubEnv(key, value)
    const { resolveDefaultStoreSaveValues } = await import('./storePresentation')

    const result = resolveDefaultStoreSaveValues(
      { slug: 'seller-shop', name: 'Seller Shop' } as never,
      { storeName: 'Seller Shop', settingsStoreName: 'Seller Shop', settingsStoreDescription: 'Seller desc' },
      'Seller Shop',
      'Seller desc',
    )

    expect(result).toEqual({ storeName: 'Seller Shop', storeDescription: 'Seller desc' })
  })
})
