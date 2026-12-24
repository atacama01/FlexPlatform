import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { currentHostname, isCustomStoreHost } from '../lib/customDomain'
import { supabase } from '../lib/supabase'
import { applyDefaultStorePresentation } from '../lib/storePresentation'
import { resolveStoreTheme, storeThemeCssVars } from '../lib/storeTheme'
import type { Store, StoreSettings } from '../types/domain'

export const DEFAULT_STORE_SLUG = 'flex-store'

interface StoreFrontResponse {
  ok: boolean
  store: Store
  settings: StoreSettings
  custom_domain?: string | null
  sourceStore?: Store
  sourceSettings?: StoreSettings
}

interface StoreSettingsContextValue {
  settings: StoreSettings | null
  store: Store | null
  /** Original DB values before any Fyndora-only presentation override. */
  sourceStore: Store | null
  sourceSettings: StoreSettings | null
  storeId: string | null
  storeSlug: string
  basePath: string
  loading: boolean
  error: string | null
  refresh: () => void
  themeVars: Record<string, string>
}

const StoreSettingsContext = createContext<StoreSettingsContextValue | null>(null)

interface Props {
  children: ReactNode
  /** Admin dashboard: force the signed-in seller's own store. */
  storeId?: string | null
}

export function StoreSettingsProvider({ children, storeId: forcedStoreId }: Props) {
  const params = useParams<{ storeSlug?: string }>()
  const routeSlug = params.storeSlug || DEFAULT_STORE_SLUG
  const customHost = !forcedStoreId && isCustomStoreHost()
  const [data, setData] = useState<StoreFrontResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)

  const refresh = useCallback(() => setNonce((value) => value + 1), [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)

    const request = customHost
      ? supabase.rpc('get_store_front_by_host', {
          p_hostname: currentHostname(),
        })
      : supabase.rpc('get_store_front', {
          p_store_id: forcedStoreId ?? null,
          p_store_slug: forcedStoreId ? null : routeSlug,
        })

    void request.then(({ data: response, error: rpcError }) => {
      if (!active) return
      if (rpcError) {
        setError(rpcError.message)
        setData(null)
      } else if (!response || !response.ok) {
        setError(
          customHost
            ? 'This domain is not connected to an active store.'
            : forcedStoreId
              ? 'This account is not linked to a store yet.'
              : 'This store does not exist or is not available.',
        )
        setData(null)
      } else {
        const payload = response as StoreFrontResponse
        const sourceStore = {
          ...payload.store,
          custom_domain: payload.custom_domain ?? null,
        }
        const presented = applyDefaultStorePresentation({
          store: sourceStore,
          settings: payload.settings,
        })
        setData({
          ...payload,
          sourceStore,
          sourceSettings: payload.settings,
          store: presented.store as Store,
          settings: presented.settings as StoreSettings,
        })
      }
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [customHost, forcedStoreId, routeSlug, nonce])

  const store = data?.store ?? null
  const themeVars = useMemo(() => storeThemeCssVars(resolveStoreTheme(store)), [store])
  const value: StoreSettingsContextValue = {
    settings: data?.settings ?? null,
    store,
    sourceStore: data?.sourceStore ?? data?.store ?? null,
    sourceSettings: data?.sourceSettings ?? data?.settings ?? null,
    storeId: store?.id ?? null,
    storeSlug: store?.slug ?? routeSlug,
    basePath:
      store && !customHost && store.slug !== DEFAULT_STORE_SLUG
        ? `/s/${store.slug}`
        : '',
    loading,
    error,
    refresh,
    themeVars,
  }

  return <StoreSettingsContext.Provider value={value}>{children}</StoreSettingsContext.Provider>
}

export function useStoreSettingsContext(): StoreSettingsContextValue {
  const context = useContext(StoreSettingsContext)
  if (!context) {
    throw new Error('useStoreSettingsContext must be used inside StoreSettingsProvider')
  }
  return context
}

/** Storefront links that work on both the default store and /s/:slug stores. */
export function useStorePath() {
  const { basePath } = useStoreSettingsContext()
  return (path: string) => `${basePath}${path === '/' ? '' : path}`
}
