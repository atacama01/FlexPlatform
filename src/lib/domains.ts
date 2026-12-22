import { supabase } from './supabase'
import type { CustomDomain } from '../types/domain'

export class DomainApiError extends Error {
  code: string

  constructor(message: string, code = 'UNKNOWN') {
    super(message)
    this.name = 'DomainApiError'
    this.code = code
  }
}

async function request(action: 'get' | 'add' | 'remove' | 'cleanup', hostname?: string) {
  const { data: sessionData } = await supabase.auth.getSession()
  const token = sessionData.session?.access_token
  if (!token) {
    throw new DomainApiError('Sign in to manage a custom domain.', 'UNAUTHORISED')
  }

  const response = await fetch('/api/domains', {
    method: action === 'get' ? 'GET' : action === 'remove' ? 'DELETE' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(action === 'add' || action === 'cleanup'
      ? { body: JSON.stringify({ action, hostname }) }
      : {}),
  })

  const body = (await response.json().catch(() => null)) as
    | { domain?: CustomDomain | null; error?: { code?: string; message?: string } }
    | null
  if (!response.ok || body?.error) {
    throw new DomainApiError(
      body?.error?.message || 'The domain request failed.',
      body?.error?.code || 'UNKNOWN',
    )
  }
  return body?.domain ?? null
}

export function fetchCustomDomain(): Promise<CustomDomain | null> {
  return request('get')
}

export function addCustomDomain(hostname: string): Promise<CustomDomain | null> {
  return request('add', hostname)
}

export function removeCustomDomain(): Promise<null> {
  return request('remove') as Promise<null>
}

export function retryDomainCleanup(): Promise<null> {
  return request('cleanup') as Promise<null>
}
