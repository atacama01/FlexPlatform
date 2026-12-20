import { describe, expect, it } from 'vitest'
import { formatDzd, initials, pluralize } from './format'

describe('formatDzd', () => {
  it('formats whole dinars with grouped thousands', () => {
    expect(formatDzd(0)).toBe('0 DZD')
    expect(formatDzd(2500)).toBe('2\u202F500 DZD')
    expect(formatDzd(1234567)).toBe('1\u202F234\u202F567 DZD')
  })

  it('uses a non-breaking narrow space separator (safe in RTL)', () => {
    const value = formatDzd(1200)
    expect(value).toContain('\u202F')
    // No normal spaces inside the number group (only the final " DZD" separator is a normal space).
    expect(value.replace(' DZD', '')).not.toContain(' ')
  })

  it('falls back to zero for invalid values', () => {
    expect(formatDzd(null)).toBe('0 DZD')
    expect(formatDzd(undefined)).toBe('0 DZD')
    expect(formatDzd(Number.NaN)).toBe('0 DZD')
  })
})

describe('initials', () => {
  it('uses the first and last name', () => {
    expect(initials('Amina Benali')).toBe('AB')
  })

  it('handles a single name and empty input', () => {
    expect(initials('Flex Store')).toBe('FS')
    expect(initials('   ')).toBe('F')
  })
})

describe('pluralize', () => {
  it('uses the singular for one item', () => {
    expect(pluralize(1, 'order')).toBe('1 order')
  })

  it('uses the default and custom plural forms', () => {
    expect(pluralize(3, 'order')).toBe('3 orders')
    expect(pluralize(2, 'wilaya', 'wilayas')).toBe('2 wilayas')
  })
})
