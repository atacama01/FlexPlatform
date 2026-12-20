import { describe, expect, it } from 'vitest'
import {
  buildStoreThemeVars,
  isHexColor,
  normalizeHexColor,
  storeThemeCssText,
} from './storeTheme'

describe('hex color input', () => {
  it('accepts pasted codes with or without # and shorthand', () => {
    expect(normalizeHexColor('#FFC0CB', '#000000')).toBe('#ffc0cb')
    expect(normalizeHexColor('FFC0CB', '#000000')).toBe('#ffc0cb')
    expect(normalizeHexColor(' #fbc ', '#000000')).toBe('#ffbbcc')
    expect(isHexColor('#FFC0CB')).toBe(true)
    expect(isHexColor('FFC0CB')).toBe(true)
    expect(isHexColor('pink')).toBe(false)
  })

  it('falls back on invalid values', () => {
    expect(normalizeHexColor('#ffc0c', '#1f6a5a')).toBe('#1f6a5a')
    expect(normalizeHexColor('', '#1f6a5a')).toBe('#1f6a5a')
  })
})

describe('store theme derivation', () => {
  const pink = { primary: '#ffc0cb', secondary: '#ffe4e6', accent: '#ffb347' }
  const blue = { primary: '#0f5e83', secondary: '#d8e7f0', accent: '#e6a85c' }

  it('keeps the chosen hue in the dark background instead of fixed navy', () => {
    const pinkDark = buildStoreThemeVars(pink).dark
    const blueDark = buildStoreThemeVars(blue).dark

    const pinkBg = pinkDark['--fs-bg']
    const blueBg = blueDark['--fs-bg']

    // Pink: red dominant. Blue: blue dominant.
    expect(Number.parseInt(pinkBg.slice(1, 3), 16)).toBeGreaterThan(
      Number.parseInt(pinkBg.slice(5, 7), 16),
    )
    expect(Number.parseInt(blueBg.slice(5, 7), 16)).toBeGreaterThan(
      Number.parseInt(blueBg.slice(1, 3), 16),
    )
    expect(pinkBg).not.toBe(blueBg)
  })

  it('uses the chosen primary for dark call-to-action surfaces', () => {
    expect(buildStoreThemeVars(pink).dark['--fs-brand-surface']).toBe('#ffc0cb')
  })

  it('keeps dark text readable and provides theme-aware gradient tokens', () => {
    const { dark } = buildStoreThemeVars(pink)
    expect(dark['--fs-text']).toMatch(/^#[0-9a-f]{6}$/)
    expect(dark['--fs-shadow-rgb']).toMatch(/^\d+, \d+, \d+$/)
    expect(dark['--fs-glow']).toContain('rgba(')
    expect(dark['--fs-bg-start']).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('emits light and dark scoped CSS', () => {
    const css = storeThemeCssText(pink)
    expect(css).toContain('#storefront-root{')
    expect(css).toContain("html[data-theme='dark'] #storefront-root{")
    expect(css).toContain('--fs-brand-surface:#ffc0cb')
  })
})
