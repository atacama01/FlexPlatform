import type { StoreLanguage } from '../context/StoreLanguageContext'

export type StoreFontFamily =
  | 'default'
  | 'elegant'
  | 'modern'
  | 'minimal'
  | 'bold'
  | 'soft'
  | 'classic'
  | 'artistic'
  | 'creative'

export type StoreFontScope = 'all' | 'titles'

export interface StoreFontPreset {
  id: StoreFontFamily
  labelKey:
    | 'adminFontDefault'
    | 'adminFontElegant'
    | 'adminFontModern'
    | 'adminFontMinimal'
    | 'adminFontBold'
    | 'adminFontSoft'
    | 'adminFontClassic'
    | 'adminFontArtistic'
    | 'adminFontCreative'
  /** CSS font stack for Latin text (body and display). */
  enBody: string
  enDisplay: string
  /** CSS font stack for Arabic text (body and display). */
  arabic: string
  /** Google Fonts families to load when this preset is active (empty for defaults). */
  googleFamilies: string[]
}

const EXISTING_EN_BODY =
  "'Avenir Next', 'Segoe UI', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
const EXISTING_EN_DISPLAY =
  "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif"
const EXISTING_ARABIC = "'Cairo', 'Noto Sans Arabic', 'Tahoma', 'Arial', sans-serif"

function pairedPreset(
  id: Exclude<StoreFontFamily, 'default'>,
  labelKey: StoreFontPreset['labelKey'],
  enFont: string,
  arFont: string,
  googleFamilies: string[],
  fallback: { en: string; ar: string },
): StoreFontPreset {
  const enStack = `'${enFont}', ${fallback.en}`
  const arStack = `'${arFont}', ${fallback.ar}`
  return {
    id,
    labelKey,
    enBody: enStack,
    enDisplay: enStack,
    arabic: arStack,
    googleFamilies,
  }
}

export const STORE_FONT_FAMILIES: readonly StoreFontPreset[] = [
  {
    id: 'default',
    labelKey: 'adminFontDefault',
    enBody: EXISTING_EN_BODY,
    enDisplay: EXISTING_EN_DISPLAY,
    arabic: EXISTING_ARABIC,
    googleFamilies: [],
  },
  pairedPreset(
    'elegant',
    'adminFontElegant',
    'Playfair Display',
    'Noto Naskh Arabic',
    ['Playfair Display:wght@400;500;600;700;800', 'Noto Naskh Arabic:wght@400;500;600;700'],
    { en: EXISTING_EN_DISPLAY, ar: EXISTING_ARABIC },
  ),
  pairedPreset(
    'modern',
    'adminFontModern',
    'Inter',
    'IBM Plex Sans Arabic',
    ['Inter:wght@400;500;600;700;800', 'IBM Plex Sans Arabic:wght@400;500;600;700'],
    { en: EXISTING_EN_BODY, ar: EXISTING_ARABIC },
  ),
  pairedPreset(
    'minimal',
    'adminFontMinimal',
    'DM Sans',
    'Tajawal',
    ['DM Sans:wght@400;500;600;700;800', 'Tajawal:wght@400;500;700;800'],
    { en: EXISTING_EN_BODY, ar: EXISTING_ARABIC },
  ),
  pairedPreset(
    'bold',
    'adminFontBold',
    'Montserrat',
    'Alexandria',
    ['Montserrat:wght@400;500;600;700;800', 'Alexandria:wght@400;500;600;700;800'],
    { en: EXISTING_EN_BODY, ar: EXISTING_ARABIC },
  ),
  pairedPreset(
    'soft',
    'adminFontSoft',
    'Lato',
    'Cairo',
    ['Lato:wght@400;700;900'],
    { en: EXISTING_EN_BODY, ar: EXISTING_ARABIC },
  ),
  pairedPreset(
    'classic',
    'adminFontClassic',
    'Cormorant Garamond',
    'Aref Ruqaa',
    ['Cormorant Garamond:wght@400;500;600;700', 'Aref Ruqaa:wght@400;700'],
    { en: EXISTING_EN_DISPLAY, ar: EXISTING_ARABIC },
  ),
  pairedPreset(
    'artistic',
    'adminFontArtistic',
    'Bodoni Moda',
    'Amiri',
    ['Bodoni Moda:wght@400;500;600;700;800', 'Amiri:wght@400;700'],
    { en: EXISTING_EN_DISPLAY, ar: EXISTING_ARABIC },
  ),
  pairedPreset(
    'creative',
    'adminFontCreative',
    'Playwrite US Modern',
    'Reem Kufi Ink',
    ['Playwrite US Modern:wght@400', 'Reem Kufi Ink'],
    { en: EXISTING_EN_BODY, ar: EXISTING_ARABIC },
  ),
]

export const DEFAULT_STORE_FONT: StoreFontFamily = 'default'
export const DEFAULT_STORE_FONT_SCOPE: StoreFontScope = 'all'

const VALID_FONT_IDS = new Set<string>(STORE_FONT_FAMILIES.map((preset) => preset.id))
const VALID_SCOPES = new Set<string>(['all', 'titles'])

export function normalizeStoreFont(value: string | null | undefined): StoreFontFamily {
  return value && VALID_FONT_IDS.has(value) ? (value as StoreFontFamily) : DEFAULT_STORE_FONT
}

export function normalizeStoreFontScope(
  value: string | null | undefined,
): StoreFontScope {
  return value && VALID_SCOPES.has(value)
    ? (value as StoreFontScope)
    : DEFAULT_STORE_FONT_SCOPE
}

export function getStoreFontPreset(value: string | null | undefined): StoreFontPreset {
  return STORE_FONT_FAMILIES.find((preset) => preset.id === normalizeStoreFont(value)) ??
    STORE_FONT_FAMILIES[0]
}

/** CSS variables applied to #storefront-root for the active store language and scope. */
export function storeFontCssVars(
  value: string | null | undefined,
  language: StoreLanguage,
  scope: string | null | undefined = DEFAULT_STORE_FONT_SCOPE,
): Record<string, string> {
  const preset = getStoreFontPreset(value)
  const titleScope = normalizeStoreFontScope(scope) === 'titles'
  const bodyEn = titleScope ? EXISTING_EN_BODY : preset.enBody
  const bodyAr = titleScope ? EXISTING_ARABIC : preset.arabic
  return {
    '--font-sans': language === 'ar' ? bodyAr : bodyEn,
    '--font-display': language === 'ar' ? preset.arabic : preset.enDisplay,
    '--font-arabic': bodyAr,
  }
}

export function storeFontLinkHref(value: string | null | undefined): string | null {
  const families = getStoreFontPreset(value).googleFamilies
  if (!families.length) return null
  const query = families
    .map((family) => `family=${family.replace(/ /g, '+')}`)
    .join('&')
  return `https://fonts.googleapis.com/css2?${query}&display=swap`
}
