import { describe, expect, it } from 'vitest'
import { isPngImageUrl, splitProductStory } from './productLanding'

describe('splitProductStory', () => {
  it('splits description into sentences and keeps punctuation', () => {
    expect(splitProductStory('Soft cotton. Made by hand! Ships fast?')).toEqual([
      'Soft cotton.',
      'Made by hand!',
      'Ships fast?',
    ])
  })

  it('splits on new lines and Arabic question marks', () => {
    expect(splitProductStory('مصنوع يدويًا؟\nخفيف ومريح.')).toEqual([
      'مصنوع يدويًا؟',
      'خفيف ومريح.',
    ])
  })

  it('returns empty array for blank descriptions', () => {
    expect(splitProductStory('   \n  ')).toEqual([])
  })

  it('keeps a single chunk when there is no sentence punctuation', () => {
    expect(splitProductStory('Premium metal stand')).toEqual(['Premium metal stand'])
  })
})

describe('isPngImageUrl', () => {
  it('detects png URLs', () => {
    expect(isPngImageUrl('https://example.com/a.png')).toBe(true)
    expect(isPngImageUrl('https://example.com/a.PNG?x=1')).toBe(true)
    expect(isPngImageUrl('https://example.com/a.webp')).toBe(false)
    expect(isPngImageUrl(null)).toBe(false)
  })
})
