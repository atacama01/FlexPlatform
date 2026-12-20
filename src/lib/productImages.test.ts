import { describe, expect, it } from 'vitest'
import { productThumbnailUrl } from './productImages'

describe('productThumbnailUrl', () => {
  it('derives the stored 500px variant for store asset URLs', () => {
    expect(
      productThumbnailUrl(
        'https://example.supabase.co/storage/v1/object/public/store-assets/stores/store-1/products/abc123.webp',
      ),
    ).toBe(
      'https://example.supabase.co/storage/v1/object/public/store-assets/stores/store-1/products/abc123-thumb.webp',
    )
  })

  it('keeps query strings and fragments out of the filename', () => {
    expect(
      productThumbnailUrl(
        '/storage/v1/object/public/store-assets/stores/s1/products/photo.jpg?v=2#top',
      ),
    ).toBe('/storage/v1/object/public/store-assets/stores/s1/products/photo-thumb.jpg')
  })

  it('returns null for external, non-store, or already-thumbnail URLs', () => {
    expect(productThumbnailUrl('https://cdn.example.com/photo.jpg')).toBeNull()
    expect(productThumbnailUrl('/media/photo.jpg')).toBeNull()
    expect(
      productThumbnailUrl(
        '/storage/v1/object/public/store-assets/stores/s1/products/photo-thumb.jpg',
      ),
    ).toBeNull()
    expect(productThumbnailUrl(null)).toBeNull()
    expect(productThumbnailUrl('')).toBeNull()
  })
})
