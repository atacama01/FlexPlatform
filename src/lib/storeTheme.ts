import type { Store } from '../types/domain'

export interface StoreThemeColors {
  primary: string
  secondary: string
  accent: string
}

export const DEFAULT_STORE_THEME: StoreThemeColors = {
  primary: '#1f6a5a',
  secondary: '#dcebe7',
  accent: '#e29a4a',
}

export const FLEX_STORE_THEME: StoreThemeColors = {
  primary: '#0f5e83',
  secondary: '#d8e7f0',
  accent: '#e6a85c',
}

const HEX_COLOR = /^#([0-9a-fA-F]{6})$/

export function normalizeHexColor(value: string | null | undefined, fallback: string): string {
  const trimmed = (value || '').trim()
  const match = HEX_COLOR.exec(trimmed)
  return match ? `#${match[1].toLowerCase()}` : fallback
}

export function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value.trim())
}

export function resolveStoreTheme(store: Pick<Store, 'theme_primary_color' | 'theme_secondary_color' | 'theme_accent_color'> | null | undefined): StoreThemeColors {
  return {
    primary: normalizeHexColor(store?.theme_primary_color, DEFAULT_STORE_THEME.primary),
    secondary: normalizeHexColor(store?.theme_secondary_color, DEFAULT_STORE_THEME.secondary),
    accent: normalizeHexColor(store?.theme_accent_color, DEFAULT_STORE_THEME.accent),
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHexColor(hex, '#000000').slice(1)
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  }
}

function rgbToHex({ r, g, b }: { r: number; g: number; b: number }): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function mix(hexA: string, hexB: string, amount: number): string {
  const a = hexToRgb(hexA)
  const b = hexToRgb(hexB)
  const t = clamp(amount, 0, 1)
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  })
}

function linearize(channel: number): number {
  const c = channel / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex)
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

function contrastRatio(a: string, b: string): number {
  const l1 = luminance(a)
  const l2 = luminance(b)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

function pickTextColor(background: string): string {
  const white = '#f7fbff'
  const dark = '#0f1e2b'
  return contrastRatio(background, white) >= contrastRatio(background, dark) ? white : dark
}

function ensureContrast(color: string, background: string, minRatio: number): string {
  if (contrastRatio(color, background) >= minRatio) return color
  const toward = luminance(background) > 0.5 ? '#08131d' : '#f7fbff'
  for (let i = 1; i <= 20; i += 1) {
    const candidate = mix(color, toward, i * 0.05)
    if (contrastRatio(candidate, background) >= minRatio) return candidate
  }
  return toward
}

export type StoreThemeVars = Record<string, string>

export function buildStoreThemeVars(colors: StoreThemeColors): { light: StoreThemeVars; dark: StoreThemeVars } {
  const primary = normalizeHexColor(colors.primary, DEFAULT_STORE_THEME.primary)
  const secondary = normalizeHexColor(colors.secondary, DEFAULT_STORE_THEME.secondary)
  const accent = normalizeHexColor(colors.accent, DEFAULT_STORE_THEME.accent)

  const lightBg = mix(secondary, '#fbfdfc', 0.82)
  const lightSurface = '#ffffff'
  const lightSoft = mix(secondary, '#f3f8f7', 0.55)
  const lightText = '#13212b'
  const lightMuted = '#51606d'
  const lightBorder = mix(secondary, '#8fa0aa', 0.35)
  const lightBrand = ensureContrast(primary, lightBg, 3)
  const lightBrandStrong = ensureContrast(mix(primary, '#000000', 0.18), lightBg, 4.5)
  const lightBrandSurface = ensureContrast(mix(primary, '#000000', 0.12), '#ffffff', 4.5)
  const lightBrandSurfaceHover = ensureContrast(mix(primary, '#000000', 0.22), '#ffffff', 4.5)
  const lightBrandContrast = pickTextColor(lightBrandSurface)
  const lightAccent = ensureContrast(accent, lightBg, 2.2)
  const lightAccentStrong = ensureContrast(mix(accent, '#000000', 0.18), lightBg, 3)

  const darkBg = mix(primary, '#08131d', 0.88)
  const darkSurface = mix(primary, '#101d29', 0.8)
  const darkSoft = mix(secondary, '#122231', 0.84)
  const darkText = '#e7eff6'
  const darkMuted = '#aab8c5'
  const darkBorder = mix(secondary, '#6f8496', 0.55)
  const darkBrand = ensureContrast(mix(primary, '#ffffff', 0.35), darkBg, 4.5)
  const darkBrandStrong = ensureContrast(mix(primary, '#ffffff', 0.5), darkBg, 4.5)
  const darkBrandSurface = ensureContrast(mix(primary, '#ffffff', 0.2), darkBg, 3)
  const darkBrandSurfaceHover = ensureContrast(mix(primary, '#ffffff', 0.32), darkBg, 4.5)
  const darkBrandContrast = pickTextColor(darkBrandSurface)
  const darkAccent = ensureContrast(mix(accent, '#ffffff', 0.18), darkBg, 3)
  const darkAccentStrong = ensureContrast(mix(accent, '#ffffff', 0.32), darkBg, 4.5)

  const common = {
    '--fs-danger': '#a63a3a',
    '--fs-danger-soft': '#f8eded',
    '--fs-danger-surface': '#a63a3a',
    '--fs-danger-surface-hover': '#8f2f2f',
    '--fs-danger-contrast': '#fff8f8',
    '--fs-success': '#2e7a58',
    '--fs-success-soft': '#edf6f2',
    '--fs-warning': '#8f5f18',
    '--fs-warning-soft': '#faf5eb',
    '--fs-info': '#426887',
    '--fs-info-soft': '#eff4f8',
  }

  return {
    light: {
      ...common,
      '--fs-bg': lightBg,
      '--fs-surface': lightSurface,
      '--fs-text': lightText,
      '--fs-brand': lightBrand,
      '--fs-brand-strong': lightBrandStrong,
      '--fs-brand-surface': lightBrandSurface,
      '--fs-brand-surface-hover': lightBrandSurfaceHover,
      '--fs-brand-contrast': lightBrandContrast,
      '--fs-glacier': mix(secondary, '#c8d9d5', 0.55),
      '--fs-soft': lightSoft,
      '--fs-border': lightBorder,
      '--fs-text-muted': lightMuted,
      '--fs-accent': lightAccent,
      '--fs-accent-strong': lightAccentStrong,
      '--fs-highlight': mix(accent, '#f7dcae', 0.55),
    },
    dark: {
      ...common,
      '--fs-danger': '#e07a7a',
      '--fs-danger-soft': '#3a1f24',
      '--fs-danger-surface': '#b45151',
      '--fs-danger-surface-hover': '#c56262',
      '--fs-danger-contrast': '#fff7f7',
      '--fs-success': '#79c7a1',
      '--fs-success-soft': '#173127',
      '--fs-warning': '#e7c27a',
      '--fs-warning-soft': '#352a14',
      '--fs-info': '#8eb7d8',
      '--fs-info-soft': '#172733',
      '--fs-bg': darkBg,
      '--fs-surface': darkSurface,
      '--fs-text': darkText,
      '--fs-brand': darkBrand,
      '--fs-brand-strong': darkBrandStrong,
      '--fs-brand-surface': darkBrandSurface,
      '--fs-brand-surface-hover': darkBrandSurfaceHover,
      '--fs-brand-contrast': darkBrandContrast,
      '--fs-glacier': mix(secondary, '#4d6678', 0.7),
      '--fs-soft': darkSoft,
      '--fs-border': darkBorder,
      '--fs-text-muted': darkMuted,
      '--fs-accent': darkAccent,
      '--fs-accent-strong': darkAccentStrong,
      '--fs-highlight': mix(accent, '#8f6930', 0.65),
    },
  }
}

export function storeThemeCssVars(colors: StoreThemeColors): StoreThemeVars {
  const { light, dark } = buildStoreThemeVars(colors)
  const vars: StoreThemeVars = { ...light }
  for (const [key, value] of Object.entries(dark)) {
    vars[key.replace('--fs-', '--fs-dark-')] = value
  }
  return vars
}

export function storeThemeCssText(colors: StoreThemeColors): string {
  const vars = storeThemeCssVars(colors)
  const light = Object.entries(vars)
    .filter(([key]) => !key.startsWith('--fs-dark-'))
    .map(([key, value]) => `${key}:${value}`)
    .join(';')
  const dark = Object.entries(vars)
    .filter(([key]) => key.startsWith('--fs-dark-'))
    .map(([key, value]) => `${key.replace('--fs-dark-', '--fs-')}:${value}`)
    .join(';')
  return `#storefront-root{${light}}#storefront-root[data-theme='dark']{${dark}}`
}