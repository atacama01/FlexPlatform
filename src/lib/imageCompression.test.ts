import { describe, expect, it } from 'vitest'
import {
  COMPRESSION_ATTEMPTS,
  MAX_IMAGE_SIDE,
  MAX_ORIGINAL_IMAGE_BYTES,
  MAX_STORED_IMAGE_BYTES,
  TARGET_STORED_IMAGE_BYTES,
  fitImageDimensions,
  formatImageSize,
} from './imageCompression'

describe('fitImageDimensions', () => {
  it('scales landscape images down to the maximum side', () => {
    expect(fitImageDimensions(4000, 3000, 2000)).toEqual({
      width: 2000,
      height: 1500,
    })
  })

  it('scales portrait images down to the maximum side', () => {
    expect(fitImageDimensions(3000, 4000, 2000)).toEqual({
      width: 1500,
      height: 2000,
    })
  })

  it('never upscales smaller images', () => {
    expect(fitImageDimensions(900, 600, 2000)).toEqual({
      width: 900,
      height: 600,
    })
  })

  it('keeps at least one pixel and roughly preserves the aspect ratio', () => {
    const result = fitImageDimensions(1, 4000, 2000)
    expect(result.width).toBe(1)
    expect(result.height).toBe(MAX_IMAGE_SIDE)
    expect(fitImageDimensions(4000, 1, 2000)).toEqual({
      width: 2000,
      height: 1,
    })
  })
})

describe('compression settings', () => {
  it('accepts originals up to 20 MB and caps stored copies at 5 MB', () => {
    expect(MAX_ORIGINAL_IMAGE_BYTES).toBe(20 * 1024 * 1024)
    expect(TARGET_STORED_IMAGE_BYTES).toBe(2 * 1024 * 1024)
    expect(MAX_STORED_IMAGE_BYTES).toBe(5 * 1024 * 1024)
  })

  it('starts at the highest quality within the 2000 px limit', () => {
    expect(COMPRESSION_ATTEMPTS[0]).toEqual({ maxSide: 2000, quality: 0.9 })
    for (const attempt of COMPRESSION_ATTEMPTS) {
      expect(attempt.maxSide).toBeLessThanOrEqual(MAX_IMAGE_SIDE)
      expect(attempt.quality).toBeGreaterThanOrEqual(0.7)
      expect(attempt.quality).toBeLessThanOrEqual(0.9)
    }
  })

  it('falls back to progressively smaller sides only after full-size attempts', () => {
    const firstSmallerSide = COMPRESSION_ATTEMPTS.findIndex(
      (attempt) => attempt.maxSide < MAX_IMAGE_SIDE,
    )
    expect(firstSmallerSide).toBeGreaterThan(0)
    expect(
      COMPRESSION_ATTEMPTS.slice(0, firstSmallerSide).every(
        (attempt) => attempt.maxSide === MAX_IMAGE_SIDE,
      ),
    ).toBe(true)
  })
})

describe('formatImageSize', () => {
  it('prints kilobytes below 1 MB and megabytes above it', () => {
    expect(formatImageSize(400 * 1024)).toBe('400 KB')
    expect(formatImageSize(1.5 * 1024 * 1024)).toBe('1.5 MB')
  })
})
