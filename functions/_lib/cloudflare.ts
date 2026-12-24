import { domainManagementDisabledMessage, isDomainManagementEnabled } from './deployment'
import type { Env } from './types'

export type CloudflareDomainStatus =
  | 'initializing'
  | 'pending'
  | 'active'
  | 'deactivated'
  | 'error'
  | 'unknown'

export interface CloudflareDomainRecord {
  name: string
  status: CloudflareDomainStatus
  txtName?: string
  txtValue?: string
}

export class CloudflareApiError extends Error {
  status: number
  code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'CloudflareApiError'
    this.status = status
    this.code = code
  }
}

interface CloudflareEnvelope<T> {
  success?: boolean
  errors?: Array<{ code?: number | string; message?: string }>
  result?: T
}

function normalizeStatus(value: unknown): CloudflareDomainStatus {
  if (
    value === 'initializing' ||
    value === 'pending' ||
    value === 'active' ||
    value === 'deactivated' ||
    value === 'error'
  ) {
    return value
  }
  return 'unknown'
}

function parseDomainRecord(value: unknown): CloudflareDomainRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const name = typeof record.name === 'string' ? record.name.trim().toLowerCase() : ''
  if (!name) return null

  const validation = record.validation_data
  const recordData =
    validation && typeof validation === 'object'
      ? (validation as Record<string, unknown>)
      : record

  const txtName =
    typeof recordData.txt_name === 'string' ? recordData.txt_name.trim() : undefined
  const txtValue =
    typeof recordData.txt_value === 'string' ? recordData.txt_value.trim() : undefined

  return {
    name,
    status: normalizeStatus(record.status),
    ...(txtName ? { txtName } : {}),
    ...(txtValue ? { txtValue } : {}),
  }
}

async function request<T>(
  env: Env,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  if (!isDomainManagementEnabled(env)) {
    throw new CloudflareApiError(
      domainManagementDisabledMessage(env),
      503,
      'CUSTOM_DOMAIN_MANAGEMENT_DISABLED',
    )
  }

  const token = env.CLOUDFLARE_API_TOKEN?.trim()
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim()
  const project = env.CLOUDFLARE_PAGES_PROJECT?.trim()

  if (!token || !accountId || !project) {
    throw new CloudflareApiError(
      'Custom domains are not configured on the server.',
      503,
      'CLOUDFLARE_NOT_CONFIGURED',
    )
  }

  const apiBase = (env.CLOUDFLARE_API_BASE || 'https://api.cloudflare.com/client/v4')
    .trim()
    .replace(/\/+$/, '')
  const response = await fetch(
    `${apiBase}/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(project)}/domains${path}`,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    },
  )

  const body = (await response.json().catch(() => null)) as CloudflareEnvelope<T> | null
  if (!response.ok || body?.success === false) {
    const detail = body?.errors?.map((item) => item.message).filter(Boolean).join('; ')
    throw new CloudflareApiError(
      detail || `Cloudflare request failed (${response.status}).`,
      response.status,
      body?.errors?.[0]?.code ? String(body.errors[0].code) : undefined,
    )
  }

  if (!body || body.success !== true) {
    throw new CloudflareApiError('Cloudflare returned an invalid response.', 502)
  }
  return body.result as T
}

function domainPath(hostname: string): string {
  return `/${encodeURIComponent(hostname)}`
}

export async function addPagesDomain(
  env: Env,
  hostname: string,
): Promise<CloudflareDomainRecord | null> {
  const result = await request<unknown>(env, '', {
    method: 'POST',
    body: JSON.stringify({ name: hostname }),
  })
  return parseDomainRecord(result)
}

export async function getPagesDomain(
  env: Env,
  hostname: string,
): Promise<CloudflareDomainRecord | null> {
  const result = await request<unknown>(env, domainPath(hostname), { method: 'GET' })
  return parseDomainRecord(result)
}

export async function deletePagesDomain(
  env: Env,
  hostname: string,
): Promise<void> {
  try {
    await request<unknown>(env, domainPath(hostname), { method: 'DELETE' })
  } catch (error) {
    if (error instanceof CloudflareApiError && error.status === 404) return
    throw error
  }
}

export async function verifyPagesDomainDetached(
  env: Env,
  hostname: string,
): Promise<void> {
  let record: CloudflareDomainRecord | null
  try {
    record = await getPagesDomain(env, hostname)
  } catch (error) {
    if (error instanceof CloudflareApiError && error.status === 404) return
    throw error
  }
  if (record) {
    throw new CloudflareApiError(
      'Cloudflare still has this domain attached.',
      409,
      'DOMAIN_STILL_ATTACHED',
    )
  }
}
