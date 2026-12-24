import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const FYNDORA_ENV = {
  VITE_BRAND_NAME: 'Fyndora',
  VITE_BRAND_DESCRIPTION: 'Fyndora — a simple online store with local delivery across Algeria.',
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

describe('Fyndora branding configuration', () => {
  beforeEach(() => {
    vi.resetModules()
    clearBrandEnv()
  })

  afterEach(() => {
    clearBrandEnv()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('defaults to legacy Flex Store values when unconfigured', async () => {
    const brand = await import('./brand')
    const deployment = await import('./deployment')

    expect(brand.brandName).toBe('Flex Store')
    expect(brand.brandLogoUrl).toBe('/flexstore-logo.png')
    expect(brand.supportEmail).toBe('flexflex.store@gmail.com')
    expect(brand.isFyndoraBrand()).toBe(false)
    expect(deployment.deploymentTarget).toBe('flexstore')
    expect(deployment.isFyndoraDeployment()).toBe(false)
    expect(deployment.customDomainManagementEnabled()).toBe(true)
  })

  it('uses Fyndora branding and disables domain management for the Fyndora target', async () => {
    for (const [key, value] of Object.entries(FYNDORA_ENV)) vi.stubEnv(key, value)

    const brand = await import('./brand')
    const deployment = await import('./deployment')
    const upgrade = await import('../lib/upgrade')

    expect(brand.brandName).toBe('Fyndora')
    expect(brand.brandSlug).toBe('fyndora')
    expect(brand.brandLogoUrl).toBe('/flexstore-logo.png')
    expect(brand.isFyndoraBrand()).toBe(true)
    expect(deployment.deploymentTarget).toBe('fyndora')
    expect(deployment.isFyndoraDeployment()).toBe(true)
    expect(deployment.customDomainManagementEnabled()).toBe(false)
    expect(upgrade.UPGRADE_CONTACT.email).toBe('flexflex.store@gmail.com')
    expect(upgrade.buildUpgradeMessage({
      storeName: 'My Shop',
      storeSlug: 'my-shop',
      currentPlan: 'free',
    })).toContain('Hello Fyndora')
    expect(upgrade.mailtoUpgradeUrl('hello')).toContain('Fyndora%20plan%20upgrade%20request')
  })

  it('overrides only the shared default store presentation on Fyndora', async () => {
    for (const [key, value] of Object.entries(FYNDORA_ENV)) vi.stubEnv(key, value)
    const { applyDefaultStorePresentation } = await import('../lib/storePresentation')

    const baseStore = {
      id: 'store-1',
      slug: 'flex-store',
      name: 'Flex Store',
      plan: 'free' as const,
      status: 'active' as const,
      accent_color: '#000',
      remove_branding: false,
      max_products: 10,
      max_orders_per_month: 10,
      max_images: 10,
      max_categories: 10,
      customer_emails_enabled: false,
      theme_primary_color: '#000',
      theme_secondary_color: '#000',
      theme_accent_color: '#000',
      mascot_enabled: false,
      mascot_pack: 'flexy',
      font_family: 'sans',
      font_scope: 'all',
    }
    const baseSettings = {
      id: 's-1',
      store_id: 'store-1',
      store_name: 'Flex Store',
      store_description: 'A small personal store',
      logo_url: null,
      contact_phone: null,
      contact_email: null,
      notification_email: null,
      currency: 'DZD',
      is_open: true,
      closed_message: '',
      home_delivery_enabled: true,
      pickup_point_enabled: false,
      pickup_point_info: null,
      cash_on_delivery_enabled: true,
      payment_page_enabled: false,
      payment_slug: '',
      created_at: '',
      updated_at: '',
    }

    const presented = applyDefaultStorePresentation({ store: baseStore, settings: baseSettings })
    expect(presented.store?.name).toBe('Fyndora')
    expect(presented.settings?.store_name).toBe('Fyndora')
    // Shared database objects are never mutated in place.
    expect(baseStore.name).toBe('Flex Store')
    expect(baseSettings.store_name).toBe('Flex Store')

    const sellerStore = { ...baseStore, slug: 'seller-shop', name: 'Seller Shop' }
    const sellerSettings = { ...baseSettings, store_name: 'Seller Shop' }
    expect(applyDefaultStorePresentation({ store: sellerStore, settings: sellerSettings })).toEqual({
      store: sellerStore,
      settings: sellerSettings,
    })
  })

  it('interpolates {brand} in English and Arabic translations', async () => {
    vi.stubEnv('VITE_BRAND_NAME', 'Fyndora')
    const { StoreLanguageProvider, useStoreLanguage } = await import(
      '../context/StoreLanguageContext'
    )

    function Probe() {
      const { t } = useStoreLanguage()
      return createElement('div', null, t('poweredByFlexStore'), '|', t('adminBrandingShown'))
    }

    vi.stubGlobal('window', {
      localStorage: { getItem: () => 'en', setItem: () => {} },
    })
    const enHtml = renderToStaticMarkup(
      createElement(StoreLanguageProvider, null, createElement(Probe)),
    )
    expect(enHtml).toContain('Powered by Fyndora')
    expect(enHtml).toContain('Powered by Fyndora badge')

    vi.stubGlobal('window', {
      localStorage: { getItem: () => 'ar', setItem: () => {} },
    })
    const arHtml = renderToStaticMarkup(
      createElement(StoreLanguageProvider, null, createElement(Probe)),
    )
    expect(arHtml).toContain('مدعوم بواسطة Fyndora')
  })
})
