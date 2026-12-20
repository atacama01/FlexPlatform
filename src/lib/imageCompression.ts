/**
 * Browser-side image compression.
 *
 * Sellers can choose originals up to 20 MB. Gallery images are decoded locally,
 * scaled down to a sensible screen size, and re-encoded before upload. Landing
 * hero PNGs can keep their original transparent pixels.
 */

export const MAX_ORIGINAL_IMAGE_BYTES = 20 * 1024 * 1024
export const TARGET_STORED_IMAGE_BYTES = 2 * 1024 * 1024
export const MAX_STORED_IMAGE_BYTES = 5 * 1024 * 1024
export const MAX_IMAGE_SIDE = 2000

export interface CompressionAttempt {
  maxSide: number
  quality: number
}

/**
 * Highest quality first. The first result at or below 2 MB wins. If nothing
 * reaches 2 MB, the highest-quality result at or below 5 MB is kept; only when
 * even that is impossible do we reduce the resolution further.
 */
export const COMPRESSION_ATTEMPTS: CompressionAttempt[] = [
  { maxSide: 2000, quality: 0.9 },
  { maxSide: 2000, quality: 0.82 },
  { maxSide: 2000, quality: 0.75 },
  { maxSide: 1600, quality: 0.82 },
  { maxSide: 1600, quality: 0.75 },
  { maxSide: 1400, quality: 0.82 },
  { maxSide: 1400, quality: 0.75 },
  { maxSide: 1200, quality: 0.75 },
]

export interface CompressedImage {
  file: File
  width: number
  height: number
  originalWidth: number
  originalHeight: number
}

export interface CompressImageOptions {
  preservePng?: boolean
  /** Produce a single smaller variant instead of the full-size ladder. */
  maxSide?: number
  quality?: number
}

export function fitImageDimensions(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= maxSide) return { width, height }

  const scale = maxSide / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export function formatImageSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

type ImageSource = ImageBitmap | HTMLImageElement

interface LoadedImage {
  source: ImageSource
  width: number
  height: number
  release: () => void
}

async function loadImage(file: File): Promise<LoadedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      })
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          release: () => bitmap.close(),
        }
      }
      bitmap.close()
    } catch {
      // Fall back to an <img> element below.
    }
  }

  const url = URL.createObjectURL(file)
  const image = new Image()
  image.decoding = 'async'

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () =>
        reject(
          new Error(
            'Could not read this image. It may be damaged or in an unsupported format.',
          ),
        )
      image.src = url
    })
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }

  if (image.naturalWidth === 0 || image.naturalHeight === 0) {
    URL.revokeObjectURL(url)
    throw new Error('Could not read this image.')
  }

  return {
    source: image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    release: () => URL.revokeObjectURL(url),
  }
}

let webpEncodingSupport: boolean | undefined

function canEncodeWebp(): boolean {
  if (webpEncodingSupport === undefined) {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    webpEncodingSupport = canvas
      .toDataURL('image/webp')
      .startsWith('data:image/webp')
  }
  return webpEncodingSupport
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('The browser could not encode this image.'))
      },
      type,
      quality,
    )
  })
}

function outputName(name: string, type: string): string {
  const base = name.replace(/\.[^.]+$/, '').trim() || 'image'
  const extension = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg'
  return `${base}.${extension}`
}

export async function compressImage(
  file: File,
  options: CompressImageOptions = {},
): Promise<CompressedImage> {
  const loaded = await loadImage(file)

  try {
    const preservePng = options.preservePng && file.type === 'image/png'
    const outputType = preservePng
      ? 'image/png'
      : canEncodeWebp()
        ? 'image/webp'
        : 'image/jpeg'
    const fillBackground = outputType === 'image/jpeg'

    let canvas: HTMLCanvasElement | null = null
    let context: CanvasRenderingContext2D | null = null
    let canvasWidth = 0
    let canvasHeight = 0

    let fallback: { blob: Blob; width: number; height: number } | null = null

    const attempts: CompressionAttempt[] = options.maxSide
      ? [{ maxSide: options.maxSide, quality: options.quality ?? 0.8 }]
      : COMPRESSION_ATTEMPTS

    for (const attempt of attempts) {
      const dimensions = fitImageDimensions(
        loaded.width,
        loaded.height,
        attempt.maxSide,
      )

      if (
        !canvas ||
        !context ||
        dimensions.width !== canvasWidth ||
        dimensions.height !== canvasHeight
      ) {
        canvas = document.createElement('canvas')
        canvas.width = dimensions.width
        canvas.height = dimensions.height
        context = canvas.getContext('2d')

        if (!context) {
          throw new Error('The browser could not prepare this image.')
        }

        context.imageSmoothingEnabled = true
        context.imageSmoothingQuality = 'high'

        if (fillBackground) {
          context.fillStyle = '#ffffff'
          context.fillRect(0, 0, dimensions.width, dimensions.height)
        }

        context.drawImage(
          loaded.source,
          0,
          0,
          dimensions.width,
          dimensions.height,
        )

        canvasWidth = dimensions.width
        canvasHeight = dimensions.height
      }

      const blob = await canvasToBlob(canvas, outputType, attempt.quality)

      if (blob.size <= TARGET_STORED_IMAGE_BYTES) {
        return makeResult(file, blob, canvasWidth, canvasHeight, loaded)
      }

      if (!fallback && blob.size <= MAX_STORED_IMAGE_BYTES) {
        fallback = {
          blob,
          width: canvasWidth,
          height: canvasHeight,
        }
      }
    }

    if (fallback) {
      return makeResult(
        file,
        fallback.blob,
        fallback.width,
        fallback.height,
        loaded,
      )
    }

    throw new Error(
      'This image is still larger than 5 MB after resizing. Try a smaller or simpler original.',
    )
  } finally {
    loaded.release()
  }
}

function makeResult(
  original: File,
  blob: Blob,
  width: number,
  height: number,
  loaded: LoadedImage,
): CompressedImage {
  const processed = new File([blob], outputName(original.name, blob.type), {
    type: blob.type,
    lastModified: Date.now(),
  })

  return {
    file: processed,
    width,
    height,
    originalWidth: loaded.width,
    originalHeight: loaded.height,
  }
}
