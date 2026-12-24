import type { Env } from './types'

export const LEGACY_BRAND_NAME = 'Flex Store'
export const DEFAULT_STORE_SLUG = 'flex-store'

export function getBrandName(env: Env): string {
  return env.BRAND_NAME?.trim() || LEGACY_BRAND_NAME
}

export function isFyndoraBrand(env: Env): boolean {
  return getBrandName(env).toLowerCase() === 'fyndora'
}

export function isDefaultStoreSlug(slug: string | null | undefined): boolean {
  return slug?.trim().toLowerCase() === DEFAULT_STORE_SLUG
}

export function containsLegacyBrand(value: string | null | undefined): boolean {
  return /flex\s*store|flexstore/i.test(value ?? '')
}

/**
 * Presentation-only display name for emails and order fallback text.
 * Only overrides the shared platform default store when it still carries the
 * legacy platform brand; independent seller stores are never renamed.
 */
export function displayStoreName(
  env: Env,
  args: { slug?: string | null; name?: string | null },
): string {
  const raw = (args.name || '').replace(/\s+/g, ' ').trim()
  if (
    isFyndoraBrand(env) &&
    isDefaultStoreSlug(args.slug) &&
    (!raw || containsLegacyBrand(raw))
  ) {
    return getBrandName(env)
  }
  return raw || getBrandName(env)
}
