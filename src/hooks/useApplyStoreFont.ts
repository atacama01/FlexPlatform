import { useEffect, useMemo } from 'react'
import type { StoreLanguage } from '../context/StoreLanguageContext'
import { storeFontCssVars, storeFontLinkHref } from '../lib/storeFonts'
import type { Store } from '../types/domain'

/** Load a Google Fonts stylesheet in <head> so the selected pairing renders in previews and storefronts. */
export function useFontStylesheet(href: string | null): void {
  useEffect(() => {
    if (!href) return
    let link = document.head.querySelector<HTMLLinkElement>('link[data-store-font]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'stylesheet'
      link.dataset.storeFont = 'true'
      document.head.appendChild(link)
    }
    link.href = href
  }, [href])
}

/** Resolve the seller's EN/AR font pairing and scope, and load the stylesheet needed to render it. */
export function useStoreFont(store: Store | null | undefined, language: StoreLanguage) {
  const fontFamily = store?.font_family
  const fontScope = store?.font_scope
  const { cssVars, stylesheetHref } = useMemo(
    () => ({
      cssVars: storeFontCssVars(fontFamily, language, fontScope),
      stylesheetHref: storeFontLinkHref(fontFamily),
    }),
    [fontFamily, fontScope, language],
  )
  useFontStylesheet(stylesheetHref)
  return { cssVars, stylesheetHref }
}
