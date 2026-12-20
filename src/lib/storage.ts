import {
  MAX_ORIGINAL_IMAGE_BYTES,
  compressImage,
} from './imageCompression'
import type { CompressedImage } from './imageCompression'
import { supabase } from './supabase'

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const STORE_ASSETS_URL = '/storage/v1/object/public/store-assets/'

export const MAX_PRODUCT_IMAGES = 6
export { MAX_ORIGINAL_IMAGE_BYTES }

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return 'Choose a JPEG, PNG, or WebP image.'
  }
  if (file.size > MAX_ORIGINAL_IMAGE_BYTES) {
    return 'Images must be 20 MB or smaller.'
  }
  return null
}

async function uploadProcessedImage(
  processed: CompressedImage,
  folder: 'products' | 'branding',
  storeId: string,
): Promise<{ url: string; bytes: number }> {
  const extension =
    processed.file.type === 'image/webp'
      ? 'webp'
      : processed.file.type === 'image/png'
        ? 'png'
        : 'jpg'
  const path = `stores/${storeId}/${folder}/${crypto.randomUUID()}.${extension}`

  const { error } = await supabase.storage
    .from('store-assets')
    .upload(path, processed.file, {
      cacheControl: '31536000',
      contentType: processed.file.type,
      upsert: false,
    })

  if (error) throw new Error(error.message)

  const { data } = supabase.storage.from('store-assets').getPublicUrl(path)
  return { url: data.publicUrl, bytes: processed.file.size }
}

export async function uploadStoreImage(
  file: File,
  folder: 'products' | 'branding',
  options: { preservePng?: boolean; storeId: string },
): Promise<string> {
  const validationError = validateImageFile(file)
  if (validationError) throw new Error(validationError)

  const processed = await compressImage(file, { preservePng: options.preservePng })
  const { url } = await uploadProcessedImage(processed, folder, options.storeId)
  return url
}

/** Convert one of our public URLs back into a storage object path. */
function storeAssetPath(url: string, storeId: string): string | null {
  const marker = `${STORE_ASSETS_URL}stores/${storeId}/`
  const index = url.indexOf(marker)
  if (index === -1) return null

  const path = url.slice(index + marker.length).split(/[?#]/)[0]
  if (!path || path.includes('..') || path.includes('//')) return null
  return `stores/${storeId}/${path}`
}

/**
 * Remove uploaded files that are no longer referenced by any product or by
 * store branding. Only objects under the given store are ever deleted, and a
 * URL that is still in use elsewhere (for example a shared gallery image) is
 * kept. Call after the database change has succeeded, never before.
 */
export async function deleteUnreferencedImages(
  storeId: string,
  urls: string[],
): Promise<number> {
  const candidates = [...new Set(urls.filter((url) => typeof url === 'string' && url.trim() !== ''))]
  if (candidates.length === 0) return 0

  const [productsResult, settingsResult] = await Promise.all([
    supabase
      .from('products')
      .select('image_url, image_urls, landing_image_url')
      .eq('store_id', storeId),
    supabase.from('store_settings').select('logo_url').eq('store_id', storeId),
  ])
  if (productsResult.error) throw new Error(productsResult.error.message)
  if (settingsResult.error) throw new Error(settingsResult.error.message)

  const referenced = new Set<string>()
  for (const product of productsResult.data || []) {
    if (product.image_url) referenced.add(product.image_url)
    if (product.landing_image_url) referenced.add(product.landing_image_url)
    for (const url of product.image_urls || []) {
      if (typeof url === 'string' && url.trim() !== '') referenced.add(url)
    }
  }
  for (const settings of settingsResult.data || []) {
    if (settings.logo_url) referenced.add(settings.logo_url)
  }

  const paths = candidates
    .filter((url) => !referenced.has(url))
    .map((url) => storeAssetPath(url, storeId))
    .filter((path): path is string => path !== null)

  if (paths.length === 0) return 0

  const { error } = await supabase.storage.from('store-assets').remove(paths)
  if (error) throw new Error(error.message)
  return paths.length
}

export interface UploadedStoreImages {
  urls: string[]
  bytes: number[]
}

export async function uploadStoreImages(
  files: File[],
  options: { preservePng?: boolean; storeId: string },
): Promise<UploadedStoreImages> {
  const validationErrors = files
    .map((file) => {
      const error = validateImageFile(file)
      return error ? `${file.name}: ${error}` : null
    })
    .filter((error): error is string => error !== null)

  if (validationErrors.length > 0) {
    throw new Error(validationErrors.join('\n'))
  }

  // Compress every file before uploading any of them, so a problem with one
  // image never leaves the gallery out of sync with partially uploaded files.
  const processedFiles: CompressedImage[] = []
  for (const file of files) {
    try {
      processedFiles.push(await compressImage(file, { preservePng: options.preservePng }))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Processing failed.'
      throw new Error(`${file.name}: ${message}`)
    }
  }

  const uploads: UploadedStoreImages = { urls: [], bytes: [] }
  for (const [index, processed] of processedFiles.entries()) {
    try {
      const { url, bytes } = await uploadProcessedImage(processed, 'products', options.storeId)
      uploads.urls.push(url)
      uploads.bytes.push(bytes)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Upload failed.'
      throw new Error(`${files[index].name}: ${message}`)
    }
  }
  return uploads
}
