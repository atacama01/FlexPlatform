import { compressImage, MAX_ORIGINAL_IMAGE_BYTES } from './imageCompression'
import type { CompressedImage } from './imageCompression'
import { productThumbnailUrl } from './productImages'
import { supabase } from './supabase'

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const BUCKET = 'store-assets'
const STORE_ASSETS_URL = `/storage/v1/object/public/${BUCKET}/`

export const MAX_PRODUCT_IMAGES = 6
/** Listing thumbnails are small enough for cards and carts on a slow connection. */
export const THUMBNAIL_MAX_SIDE = 500
export const THUMBNAIL_QUALITY = 0.8
export { MAX_ORIGINAL_IMAGE_BYTES }

interface ImageValidationMessages {
  invalidType?: string
  tooLarge?: string
}

export function validateImageFile(
  file: File,
  messages: ImageValidationMessages = {},
): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return messages.invalidType ?? 'Choose a JPEG, PNG, or WebP image.'
  }
  if (file.size > MAX_ORIGINAL_IMAGE_BYTES) {
    return messages.tooLarge ?? 'Images must be 20 MB or smaller.'
  }
  return null
}

function extensionFor(file: File): string {
  if (file.type === 'image/webp') return 'webp'
  if (file.type === 'image/png') return 'png'
  return 'jpg'
}

/** Add the thumbnail suffix to a filename, keeping its extension. */
function withThumbSuffix(name: string): string | null {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return null
  return `${name.slice(0, dot)}-thumb${name.slice(dot)}`
}

/**
 * Hash-based names make uploads idempotent: re-uploading the same compressed
 * image reuses the existing object instead of storing a duplicate.
 */
async function hashFile(file: File): Promise<string> {
  if (!globalThis.crypto?.subtle) return crypto.randomUUID()
  const bytes = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

async function uploadOrReuse(path: string, file: File): Promise<void> {
  const slash = path.lastIndexOf('/')
  const folder = path.slice(0, slash)
  const name = path.slice(slash + 1)

  const { data: existing, error: listError } = await supabase.storage
    .from(BUCKET)
    .list(folder, { search: name, limit: 10 })
  // A listing denial must not block uploads; the hash name plus upsert is
  // still safe if we cannot check for an existing object first.
  if (!listError && existing?.some((entry) => entry.id && entry.name === name)) return

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    // Hash names are immutable in practice; upsert avoids a race between two
    // simultaneous identical uploads turning into a failed second request.
    upsert: true,
  })
  if (error) throw new Error(error.message)
}

async function uploadProcessedImage(
  processed: CompressedImage,
  folder: 'products' | 'branding',
  storeId: string,
  withThumbnail: boolean,
): Promise<{ url: string; bytes: number }> {
  const name = `${await hashFile(processed.file)}.${extensionFor(processed.file)}`
  const path = `stores/${storeId}/${folder}/${name}`
  await uploadOrReuse(path, processed.file)

  if (withThumbnail) {
    const thumbnail = await compressImage(processed.file, {
      maxSide: THUMBNAIL_MAX_SIDE,
      quality: THUMBNAIL_QUALITY,
    })
    const thumbnailName = withThumbSuffix(name)
    if (thumbnailName) {
      await uploadOrReuse(
        `stores/${storeId}/${folder}/${thumbnailName}`,
        thumbnail.file,
      )
    }
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return { url: data.publicUrl, bytes: processed.file.size }
}

export async function uploadStoreImage(
  file: File,
  folder: 'products' | 'branding',
  options: { preservePng?: boolean; storeId: string; thumbnail?: boolean },
): Promise<string> {
  const validationError = validateImageFile(file)
  if (validationError) throw new Error(validationError)

  const processed = await compressImage(file, { preservePng: options.preservePng })
  const { url } = await uploadProcessedImage(
    processed,
    folder,
    options.storeId,
    options.thumbnail === true,
  )
  return url
}

/** Public URL back to the object paths, including its listing thumbnail. */
function storeAssetPaths(url: string, storeId: string): string[] {
  const marker = `${STORE_ASSETS_URL}stores/${storeId}/`
  const index = url.indexOf(marker)
  if (index === -1) return []

  const relative = url.slice(index + marker.length).split(/[?#]/)[0]
  if (!relative || relative.includes('..') || relative.includes('//')) return []

  const full = `stores/${storeId}/${relative}`
  const slash = relative.lastIndexOf('/')
  const thumbnailName = withThumbSuffix(relative.slice(slash + 1))
  if (!thumbnailName) return [full]
  return [full, `stores/${storeId}/${relative.slice(0, slash + 1)}${thumbnailName}`]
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
  const addReferenced = (url: string | null) => {
    if (!url) return
    for (const path of storeAssetPaths(url, storeId)) referenced.add(path)
    // A thumbnail URL can itself be stored as an image, so protect it too.
    const thumbnailUrl = productThumbnailUrl(url)
    if (thumbnailUrl) {
      for (const path of storeAssetPaths(thumbnailUrl, storeId)) referenced.add(path)
    }
  }
  for (const product of productsResult.data || []) {
    addReferenced(product.image_url)
    addReferenced(product.landing_image_url)
    for (const url of product.image_urls || []) addReferenced(url)
  }
  for (const settings of settingsResult.data || []) {
    addReferenced(settings.logo_url)
  }

  const paths = [
    ...new Set(
      candidates
        .flatMap((url) => storeAssetPaths(url, storeId))
        .filter((path) => !referenced.has(path)),
    ),
  ]

  if (paths.length === 0) return 0

  const { error } = await supabase.storage.from(BUCKET).remove(paths)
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
      const { url, bytes } = await uploadProcessedImage(processed, 'products', options.storeId, true)
      uploads.urls.push(url)
      uploads.bytes.push(bytes)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Upload failed.'
      throw new Error(`${files[index].name}: ${message}`)
    }
  }
  return uploads
}
