/**
 * Deployment-level platform branding.
 *
 * All new variables default to the legacy Flex Store values so an unconfigured
 * build behaves exactly as before. Fyndora deployments set VITE_BRAND_* values.
 */
export const LEGACY_BRAND_NAME = 'Flex Store'
export const DEFAULT_BRAND_DESCRIPTION =
  'Flex Store — a small, personal online store with simple local delivery across Algeria.'
export const DEFAULT_PLATFORM_LOGO = '/flexstore-logo.png'
export const DEFAULT_SUPPORT_EMAIL = 'flexflex.store@gmail.com'
export const DEFAULT_SUPPORT_WHATSAPP = '213000000000'

function readEnv(value: string | undefined, fallback: string): string {
  return value?.trim() || fallback
}

export const brandName = readEnv(import.meta.env.VITE_BRAND_NAME, LEGACY_BRAND_NAME)
export const brandDescription = readEnv(
  import.meta.env.VITE_BRAND_DESCRIPTION,
  DEFAULT_BRAND_DESCRIPTION,
)
export const brandLogoUrl = readEnv(import.meta.env.VITE_BRAND_LOGO, DEFAULT_PLATFORM_LOGO)
export const supportEmail = readEnv(import.meta.env.VITE_SUPPORT_EMAIL, DEFAULT_SUPPORT_EMAIL)
export const supportWhatsappNumber = readEnv(
  import.meta.env.VITE_UPGRADE_WHATSAPP,
  DEFAULT_SUPPORT_WHATSAPP,
)

export const brandSlug =
  brandName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'store'

export function isFyndoraBrand(): boolean {
  return brandName.toLowerCase() === 'fyndora'
}

export function containsLegacyBrand(value: string | null | undefined): boolean {
  return /flex\s*store|flexstore/i.test(value ?? '')
}
