import { brandDescription, brandName, containsLegacyBrand, isFyndoraBrand } from '../config/brand'
import { DEFAULT_STORE_SLUG, isFyndoraDeployment } from '../config/deployment'
import type { Store, StoreSettings } from '../types/domain'

interface DefaultStoreParts {
  store: Store | null
  settings: StoreSettings | null
}

export interface DefaultStorePresentationSource {
  storeName: string | null
  settingsStoreName: string | null
  settingsStoreDescription: string | null
}

function shouldUsePresentation(value: string | null | undefined): boolean {
  return !value?.trim() || containsLegacyBrand(value)
}

/**
 * Presentation-only override for the shared platform default store.
 *
 * Never mutates shared database records and never overrides an independent
 * seller's own store name/settings. Applies only when the store slug is the
 * platform default slug (`flex-store`) and its displayed name/description still
 * carry the legacy platform brand or are empty.
 */
export function applyDefaultStorePresentation({
  store,
  settings,
}: DefaultStoreParts): DefaultStoreParts {
  if (!isFyndoraDeployment() || !isFyndoraBrand()) return { store, settings }
  if (!store || store.slug !== DEFAULT_STORE_SLUG) return { store, settings }

  const nextStore = shouldUsePresentation(store.name)
    ? { ...store, name: brandName }
    : store

  const nextSettings = settings
    ? {
        ...settings,
        store_name: shouldUsePresentation(settings.store_name)
          ? brandName
          : settings.store_name,
        store_description: shouldUsePresentation(settings.store_description)
          ? brandDescription
          : settings.store_description,
      }
    : null

  return { store: nextStore, settings: nextSettings }
}

/**
 * Returns the original shared DB values when the UI is showing a Fyndora
 * presentation override. This prevents presentation text from being saved back.
 */
export function resolveDefaultStoreSaveValues(
  store: Store | null,
  source: DefaultStorePresentationSource,
  nextStoreName: string,
  nextStoreDescription: string,
): { storeName: string; storeDescription: string } {
  if (!isFyndoraDeployment() || !isFyndoraBrand()) {
    return { storeName: nextStoreName, storeDescription: nextStoreDescription }
  }
  if (!store || store.slug !== DEFAULT_STORE_SLUG) {
    return { storeName: nextStoreName, storeDescription: nextStoreDescription }
  }

  const storeNameOverridden = shouldUsePresentation(source.storeName)
  const descriptionOverridden = shouldUsePresentation(source.settingsStoreDescription)

  return {
    storeName:
      storeNameOverridden && nextStoreName.trim() === brandName
        ? (source.storeName ?? '')
        : nextStoreName,
    storeDescription:
      descriptionOverridden && nextStoreDescription.trim() === brandDescription
        ? (source.settingsStoreDescription ?? '')
        : nextStoreDescription,
  }
}
