import {
  MAX_ORIGINAL_IMAGE_BYTES,
  compressImage,
} from './imageCompression'
import type { CompressedImage } from './imageCompression'
import { supabase } from './supabase'

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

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
