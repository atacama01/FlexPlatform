import { useEffect, useMemo } from 'react'
import { useTheme } from '../context/ThemeContext'
import {
  buildStoreThemeVars,
  resolveStoreTheme,
  type StoreThemeVars,
} from '../lib/storeTheme'
import type { Store } from '../types/domain'

/** Resolve the seller's palette for the currently active light/dark theme. */
export function useStoreThemeVars(store: Store | null | undefined): StoreThemeVars {
  const { theme } = useTheme()
  return useMemo(
    () => buildStoreThemeVars(resolveStoreTheme(store))[theme],
    [store, theme],
  )
}

/**
 * Apply the resolved palette to the document root so every surface (including
 * overlays and pages outside #storefront-root) uses the seller's colors.
 */
export function useApplyStoreTheme(store: Store | null | undefined): StoreThemeVars {
  const vars = useStoreThemeVars(store)

  useEffect(() => {
    const root = document.documentElement
    const previous = new Map<string, string>()
    for (const [key, value] of Object.entries(vars)) {
      previous.set(key, root.style.getPropertyValue(key))
      root.style.setProperty(key, value)
    }
    return () => {
      for (const [key, value] of previous) {
        if (value) root.style.setProperty(key, value)
        else root.style.removeProperty(key)
      }
    }
  }, [vars])

  return vars
}
