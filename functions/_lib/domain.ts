export type StorePlan = 'free' | 'starter' | 'pro'
export type DomainState = 'pending_dns' | 'active' | 'error' | 'cleanup_failed'

export interface DomainStoreRef {
  id: string
  owner_user_id: string | null
  plan: StorePlan
  status?: string
}

export interface HostnameResult {
  ok: boolean
  hostname?: string
  code?: string
  message?: string
}

const PLATFORM_HOST_SUFFIXES = [
  'pages.dev',
  'workers.dev',
  'supabase.co',
  'localhost',
  '127.0.0.1',
]

export function normalizeHostname(input: unknown): string | null {
  if (typeof input !== 'string') return null
  let value = input.trim().toLowerCase()
  if (!value) return null

  if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
    try {
      value = new URL(value).hostname.toLowerCase()
    } catch {
      return null
    }
  }

  value = value.split('/')[0]?.split('?')[0] || ''
  value = value.replace(/\.$/, '')
  if (!value || value.length > 253 || !/^[a-z\d.-]+$/.test(value)) return null
  if (value.includes('..')) return null
  return value
}

function isPlatformSuffix(hostname: string, suffix: string): boolean {
  return hostname === suffix || hostname.endsWith(`.${suffix}`)
}

export function isPlatformHostname(
  hostname: string,
  platformHost?: string | null,
): boolean {
  const value = normalizeHostname(hostname)
  if (!value) return false
  const configured = normalizeHostname(platformHost || '')
  if (configured && isPlatformSuffix(value, configured)) return true
  return PLATFORM_HOST_SUFFIXES.some((suffix) => isPlatformSuffix(value, suffix))
}

export function validateCustomHostname(
  input: unknown,
  platformHost?: string | null,
): HostnameResult {
  const hostname = normalizeHostname(input)
  if (!hostname) {
    return {
      ok: false,
      code: 'INVALID_HOSTNAME',
      message: 'Enter a valid domain name, such as shop.example.com.',
    }
  }

  const labels = hostname.split('.')
  if (labels.length < 3) {
    return {
      ok: false,
      code: 'APEX_NOT_SUPPORTED',
      message: 'Use a subdomain such as www.example.com or shop.example.com. Bare domains are not supported.',
    }
  }
  if (labels.some((label) => !/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(label))) {
    return {
      ok: false,
      code: 'INVALID_HOSTNAME',
      message: 'Domain labels may contain lowercase letters, numbers and hyphens only.',
    }
  }
  if (labels[labels.length - 1]?.length < 2) {
    return {
      ok: false,
      code: 'INVALID_HOSTNAME',
      message: 'Enter a valid domain name, such as shop.example.com.',
    }
  }
  if (/^[\d.]+$/.test(hostname)) {
    return {
      ok: false,
      code: 'INVALID_HOSTNAME',
      message: 'IP addresses cannot be used as custom domains.',
    }
  }
  if (isPlatformHostname(hostname, platformHost)) {
    return {
      ok: false,
      code: 'PLATFORM_HOSTNAME',
      message: 'Choose a domain you own, not a Flex Store or Cloudflare hostname.',
    }
  }

  return { ok: true, hostname }
}

export function isDomainPlanAllowed(plan: StorePlan | null | undefined): boolean {
  return plan === 'starter' || plan === 'pro'
}

export function storeBelongsToUser(
  store: DomainStoreRef | null | undefined,
  userId: string | null | undefined,
): boolean {
  return Boolean(store && userId && store.owner_user_id === userId)
}

export function isDomainActive(row: { status: string } | null | undefined): boolean {
  return Boolean(row && row.status === 'active')
}

export function canRetryDomainCleanup(row: { status: string } | null | undefined): boolean {
  return Boolean(row && row.status === 'cleanup_failed')
}
