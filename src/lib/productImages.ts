import type { Product } from '../types/domain'

const STORE_ASSETS_URL = '/storage/v1/object/public/store-assets/stores/'

type ProductImageFields = Pick<Product, 'image_url' | 'image_urls'>

/**
 * Small listing variant stored alongside each uploaded gallery image.
 * External images and older uploads have no variant, so callers must fall
 * back to the original URL when it cannot be loaded.
 */
export function productThumbnailUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const markerIndex = url.indexOf(STORE_ASSETS_URL)
  if (markerIndex === -1) return null

  const pathStart = markerIndex + STORE_ASSETS_URL.length
  const path = url.slice(pathStart).split(/[?#]/)[0]
  const slash = path.lastIndexOf('/')
  const filename = path.slice(slash + 1)
  const dot = filename.lastIndexOf('.')
  if (slash === -1 || dot <= 0) return null
  if (filename.slice(0, dot).endsWith('-thumb')) return null

  const thumbnail = `${filename.slice(0, dot)}-thumb${filename.slice(dot)}`
  return `${url.slice(0, pathStart + slash + 1)}${thumbnail}`
}

/** Returns the gallery, with the legacy single image as a fallback. */
export function productImageUrls(product: ProductImageFields): string[] {
  const gallery = Array.isArray(product.image_urls)
    ? product.image_urls.filter(
        (url): url is string => typeof url === 'string' && url.trim() !== '',
      )
    : []
  if (gallery.length > 0) return gallery
  return product.image_url ? [product.image_url] : []
}

export function isHttpImageUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}
