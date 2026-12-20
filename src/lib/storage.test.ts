import { describe, expect, it } from 'vitest'
import { MAX_ORIGINAL_IMAGE_BYTES, validateImageFile } from './storage'

function imageFile(size: number, type = 'image/png'): File {
  return new File([new Uint8Array(size)], 'photo.png', { type })
}

describe('validateImageFile', () => {
  it('accepts JPEG, PNG, and WebP files up to 20 MB', () => {
    expect(validateImageFile(imageFile(10 * 1024 * 1024))).toBeNull()
    expect(validateImageFile(imageFile(17 * 1024 * 1024))).toBeNull()
    expect(validateImageFile(imageFile(MAX_ORIGINAL_IMAGE_BYTES))).toBeNull()
    expect(validateImageFile(imageFile(1024, 'image/jpeg'))).toBeNull()
    expect(validateImageFile(imageFile(1024, 'image/webp'))).toBeNull()
  })

  it('rejects originals over 20 MB with a clear message', () => {
    expect(validateImageFile(imageFile(MAX_ORIGINAL_IMAGE_BYTES + 1))).toBe(
      'Images must be 20 MB or smaller.',
    )
  })

  it('still rejects unsupported file types', () => {
    expect(validateImageFile(imageFile(1024, 'image/gif'))).toBe(
      'Choose a JPEG, PNG, or WebP image.',
    )
  })
})
