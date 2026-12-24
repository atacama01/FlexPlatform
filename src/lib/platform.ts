import { supabase } from './supabase'
import type { PlanKey, Store, StoreStatus } from '../types/domain'

export interface PlatformStore extends Store {
  owner_user_id: string | null
  owner_name: string | null
  created_at: string
  products: number
  orders_this_month: number
}

export interface PlatformState {
  paused: boolean
  paused_message: string
}

interface PlatformResponse {
  stores?: PlatformStore[]
  platform?: PlatformState
  store?: PlatformStore
  login?: { email: string; temporaryPassword: string }
  error?: { code?: string; message?: string }
}

const PLATFORM_CONNECTION_ERROR =
  'Could not reach the platform API. Start the local Cloudflare Functions server on port 8788 and try again.'

const PLATFORM_REQUEST_TIMEOUT_MS = 15000

function readErrorMessage(payload: PlatformResponse | null, status: number): string {
  const message = payload?.error?.message?.trim()
  if (message) return message
  if (status === 502 || status === 503 || status === 504) return PLATFORM_CONNECTION_ERROR
  if (status >= 500) return 'The platform request could not be completed.'
  return 'The platform request could not be completed.'
}

async function readPlatformPayload(response: Response): Promise<PlatformResponse | null> {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('application/json')) {
    const text = await response.text().catch(() => '')
    if (!text.trim()) return null
    try {
      return JSON.parse(text) as PlatformResponse
    } catch {
      return null
    }
  }

  return (await response.json().catch(() => null)) as PlatformResponse | null
}

async function platformRequest(
  method: 'GET' | 'POST' | 'PATCH',
  body?: Record<string, unknown>,
): Promise<PlatformResponse> {
  const { data: session } = await supabase.auth.getSession()
  const token = session.session?.access_token
  if (!token) throw new Error('Your session has expired. Please sign in again.')

  // A crashed or stalled local Functions server can leave fetch() pending
  // forever, which would keep callers (e.g. the Platform page) in a loading
  // state indefinitely. Bound every request so callers always settle.
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), PLATFORM_REQUEST_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetch('/api/platform/stores', {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch (error) {
    if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw new Error(PLATFORM_CONNECTION_ERROR)
    }
    if (error instanceof TypeError) throw new Error(PLATFORM_CONNECTION_ERROR)
    throw error
  } finally {
    clearTimeout(timeoutId)
  }

  const payload = await readPlatformPayload(response)
  if (!response.ok) {
    throw new Error(readErrorMessage(payload, response.status))
  }
  return payload || {}
}

export function fetchPlatform(): Promise<PlatformResponse> {
  return platformRequest('GET')
}

export function createSellerStore(input: {
  fullName: string
  email: string
  password: string
  storeName: string
  slug: string
  plan: PlanKey
}): Promise<PlatformResponse> {
  return platformRequest('POST', input)
}

export function updatePlatformStore(input: {
  storeId: string
  plan?: PlanKey
  status?: StoreStatus
  removeBranding?: boolean
}): Promise<PlatformResponse> {
  return platformRequest('PATCH', input)
}

export async function setPlatformPaused(
  paused: boolean,
  message?: string,
): Promise<PlatformState> {
  const { data, error } = await supabase.rpc('set_platform_paused', {
    p_paused: paused,
    p_message: message ?? null,
  })
  if (error) throw new Error(error.message)
  return data as PlatformState
}
