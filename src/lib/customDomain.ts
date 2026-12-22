const PLATFORM_SUFFIXES = [
  'pages.dev',
  'workers.dev',
  'supabase.co',
  'localhost',
  '127.0.0.1',
]

function normalizeHostname(input: string): string {
  return input.trim().toLowerCase().replace(/\.$/, '')
}

function configuredPlatformHost(): string {
  const configured = import.meta.env.VITE_SITE_URL
  if (!configured) return ''
  try {
    return normalizeHostname(new URL(configured).hostname)
  } catch {
    return ''
  }
}

export function validateSellerDomain(input: string): string | null {
  let value = input.trim().toLowerCase()
  if (!value) return null
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
    try {
      value = new URL(value).hostname.toLowerCase()
    } catch {
      return null
    }
  }
  value = value.split('/')[0]?.split('?')[0]?.replace(/\.$/, '') || ''
  const labels = value.split('.')
  if (value.length > 253 || labels.length < 3) return null
  if (labels.some((label) => !/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(label))) return null
  if (/^[\d.]+$/.test(value) || isPlatformHostname(value)) return null
  return value
}

export function currentHostname(): string {
  return normalizeHostname(window.location.hostname)
}

export function isPlatformHostname(hostname: string): boolean {
  const value = normalizeHostname(hostname)
  const configured = configuredPlatformHost()
  if (configured && (value === configured || value.endsWith(`.${configured}`))) return true
  return PLATFORM_SUFFIXES.some(
    (suffix) => value === suffix || value.endsWith(`.${suffix}`),
  )
}

export function isCustomStoreHost(hostname = currentHostname()): boolean {
  return Boolean(hostname) && !isPlatformHostname(hostname)
}

/** Platform origin used for admin/email links, never the custom storefront host. */
export function platformOrigin(): string {
  const configured = import.meta.env.VITE_SITE_URL
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // Fall through to the current origin only on platform hosts.
    }
  }
  if (isPlatformHostname(currentHostname())) return window.location.origin
  return ''
}
