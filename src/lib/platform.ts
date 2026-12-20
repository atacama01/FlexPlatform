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

async function platformRequest(
  method: 'GET' | 'POST' | 'PATCH',
  body?: Record<string, unknown>,
): Promise<PlatformResponse> {
  const { data: session } = await supabase.auth.getSession()
  const token = session.session?.access_token
  if (!token) throw new Error('Your session has expired. Please sign in again.')

  const response = await fetch('/api/platform/stores', {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  })

  const payload = await response.json().catch(() => null) as PlatformResponse | null
  if (!response.ok) {
    throw new Error(payload?.error?.message || 'The platform request could not be completed.')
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
