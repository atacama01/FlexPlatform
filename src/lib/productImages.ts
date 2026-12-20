import type { Product } from '../types/domain'

type ProductImageFields = Pick<Product, 'image_url' | 'image_urls'>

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
