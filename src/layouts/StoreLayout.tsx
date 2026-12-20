import { useEffect, useMemo, type CSSProperties } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { FlexyMascot } from '../components/store/FlexyMascot'
import { StoreFooter } from '../components/store/StoreFooter'
import { StoreHeader } from '../components/store/StoreHeader'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { AlertTriangleIcon } from '../components/ui/icons'
import {
  StoreSettingsProvider,
  useStoreSettingsContext,
} from '../context/StoreSettingsContext'
import { CartProvider } from '../context/CartContext'
import { StoreLanguageProvider, useStoreLanguage } from '../context/StoreLanguageContext'
import { useTheme } from '../context/ThemeContext'
import { normalizeMascotPack } from '../lib/mascot'
import { buildStoreThemeVars, resolveStoreTheme } from '../lib/storeTheme'
import { cn } from '../lib/utils'

function StoreLayoutContent() {
  const { settings, store, error, refresh } = useStoreSettingsContext()
  const { t, isArabic } = useStoreLanguage()
  const { theme } = useTheme()
  const location = useLocation()
  const isProductPage = /\/product\//.test(location.pathname)
  const themeVars = useMemo(
    () => buildStoreThemeVars(resolveStoreTheme(store))[theme],
    [store, theme],
  )

  // Apply the seller's palette to the document as well, so the page background,
  // overscroll area and any portal-based overlays match the storefront.
  useEffect(() => {
    const root = document.documentElement
    const previous = new Map<string, string>()
    for (const [key, value] of Object.entries(themeVars)) {
      previous.set(key, root.style.getPropertyValue(key))
      root.style.setProperty(key, value)
    }
    return () => {
      for (const [key, value] of previous) {
        if (value) root.style.setProperty(key, value)
        else root.style.removeProperty(key)
      }
    }
  }, [themeVars])

  return (
    <div
      id="storefront-root"
      style={themeVars as CSSProperties}
      className={cn('flex min-h-screen flex-col bg-ice text-navy', isArabic && 'font-[var(--font-arabic)]')}
      dir={isArabic ? 'rtl' : 'ltr'}
    >
      <StoreHeader />

      {settings && !settings.is_open && (
        <div className="border-b border-warning/40 bg-warning-soft text-warning">
          <div className="mx-auto flex w-full max-w-6xl items-start gap-3 px-4 py-3 text-sm sm:px-6 lg:px-8">
            <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <span className="font-semibold">{t('temporarilyClosed')}</span>{' '}
              {settings.closed_message}
            </p>
          </div>
        </div>
      )}

      {error && !settings && (
        <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 lg:px-8">
          <Alert
            tone="error"
            title={t('storeCouldNotLoad')}
            className="items-center"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span>{error}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={refresh}
                className="self-start"
              >
                {t('tryAgain')}
              </Button>
            </div>
          </Alert>
        </div>
      )}

      <main className="flex-1">
        <Outlet />
      </main>
      <StoreFooter />
      {store?.mascot_enabled !== false && (
        <FlexyMascot
          size={isProductPage ? 'small' : 'large'}
          pack={normalizeMascotPack(store?.mascot_pack)}
        />
      )}
    </div>
  )
}

export function StoreLayout() {
  return (
    <StoreLanguageProvider>
      <StoreSettingsProvider>
        <StoreCartLayout />
      </StoreSettingsProvider>
    </StoreLanguageProvider>
  )
}

function StoreCartLayout() {
  const { storeId } = useStoreSettingsContext()
  return (
    <CartProvider storageKey={storeId ? `flexstore_cart_v2_${storeId}` : 'flexstore_cart_v2'}>
      <StoreLayoutContent />
    </CartProvider>
  )
}
