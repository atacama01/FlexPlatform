import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Input, Textarea } from '../../../components/ui/Fields'
import {
  ImageIcon,
  SparklesIcon,
  StoreIcon,
  UploadIcon,
  XIcon,
} from '../../../components/ui/icons'
import { MASCOT_PACKS } from '../../../lib/mascot'
import { useFontStylesheet } from '../../../hooks/useApplyStoreFont'
import {
  normalizeStoreFont,
  normalizeStoreFontScope,
  STORE_FONT_FAMILIES,
  storeFontCssVars,
  storeFontLinkHref,
} from '../../../lib/storeFonts'
import {
  DEFAULT_STORE_THEME,
  isHexColor,
  normalizeHexColor,
} from '../../../lib/storeTheme'
import { cn } from '../../../lib/utils'
import { SettingToggle, useSettingsForm } from './form'
import { useStoreLanguage } from '../../../context/StoreLanguageContext'
import type { CSSProperties } from 'react'

const mascotPreviews = import.meta.glob('../../../assets/*/svg/idle.svg', {
  eager: true,
  import: 'default',
}) as Record<string, string>

function mascotPreview(pack: string): string | undefined {
  return mascotPreviews[`../../../assets/${pack}/svg/idle.svg`]
}

export function CustomizationTab() {
  const { t, isArabic, language } = useStoreLanguage()
  const {
    form,
    setField,
    fieldErrors,
    uploading,
    logoInputRef,
    handleLogoFile,
  } = useSettingsForm()

  const selectedFont = normalizeStoreFont(form.fontFamily)
  const selectedScope = normalizeStoreFontScope(form.fontScope)
  useFontStylesheet(storeFontLinkHref(selectedFont))
  const previewVars = storeFontCssVars(selectedFont, language, selectedScope) as CSSProperties

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <StoreIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            {t('adminStorefrontIdentity')}
          </h2>
        </div>

        <div className="mt-4 space-y-4">
          <Input
            variant="admin"
            label={t('adminStoreName')}
            required
            maxLength={120}
            value={form.storeName}
            onChange={(event) => setField('storeName', event.target.value)}
            error={fieldErrors.storeName}
          />
          <Textarea
            variant="admin"
            label={t('adminShortDescription')}
            maxLength={2000}
            rows={4}
            value={form.storeDescription}
            onChange={(event) => setField('storeDescription', event.target.value)}
            error={fieldErrors.storeDescription}
            hint={t('adminStoreDescriptionHint')}
          />

          <div>
            <p className="mb-1.5 block text-[0.8rem] font-semibold text-navy">
              {t('adminStoreColors')}
            </p>
            <p className="mb-3 text-xs leading-5 text-steel">
              {t('adminStoreColorsHint')}
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {([
                { key: 'themePrimaryColor', label: t('adminPrimaryColor'), hint: t('adminPrimaryHint') },
                { key: 'themeSecondaryColor', label: t('adminSecondaryColor'), hint: t('adminSecondaryHint') },
                { key: 'themeAccentColor', label: t('adminAccentColor'), hint: t('adminAccentHint') },
              ] as const).map((item) => (
                <div key={item.key} className="admin-swatch rounded-lg border border-edge bg-frost/20 p-3">
                  <label htmlFor={`color-${item.key}`} className="block text-xs font-semibold text-navy">{item.label}</label>
                  <span className="mt-0.5 block text-[0.68rem] text-steel">{item.hint}</span>
                  <div className="mt-3 flex items-center gap-2">
                    <input
                      id={`color-${item.key}`}
                      type="color"
                      value={isHexColor(form[item.key]) ? normalizeHexColor(form[item.key], DEFAULT_STORE_THEME.primary) : DEFAULT_STORE_THEME[item.key === 'themePrimaryColor' ? 'primary' : item.key === 'themeSecondaryColor' ? 'secondary' : 'accent']}
                      onChange={(event) => setField(item.key, event.target.value)}
                      className="admin-swatch h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-edge bg-paper p-1"
                      aria-label={item.label}
                    />
                    <input
                      type="text"
                      value={form[item.key]}
                      onChange={(event) => setField(item.key, event.target.value)}
                      onBlur={() => {
                        const value = form[item.key].trim()
                        if (isHexColor(value)) setField(item.key, normalizeHexColor(value, ''))
                      }}
                      placeholder="#FFC0CB"
                      maxLength={7}
                      spellCheck={false}
                      className="admin-field min-w-0 flex-1 font-mono text-xs uppercase"
                      aria-label={t('adminHexCodeLabel', { label: item.label })}
                    />
                  </div>
                  {fieldErrors[item.key] && <p className="mt-2 text-xs text-danger">{fieldErrors[item.key]}</p>}
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-edge bg-ice/50 px-3 py-2">
              <span className="text-[0.68rem] font-semibold text-steel">{t('adminPreview')}</span>
              <span className="admin-swatch-dot h-5 w-5 rounded-full border border-edge" style={{ backgroundColor: form.themePrimaryColor }} />
              <span className="admin-swatch-dot h-5 w-5 rounded-full border border-edge" style={{ backgroundColor: form.themeSecondaryColor }} />
              <span className="admin-swatch-dot h-5 w-5 rounded-full border border-edge" style={{ backgroundColor: form.themeAccentColor }} />
              <span className="ml-auto text-[0.68rem] text-steel">{t('adminPreviewHint')}</span>
            </div>
          </div>

          <div>
            <p className="mb-1.5 block text-[0.8rem] font-semibold text-navy">
              {t('adminStoreLogo')}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-edge bg-frost/30">
                {form.logoUrl ? (
                  <img
                    src={form.logoUrl}
                    alt={t('adminStoreLogoPreview')}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImageIcon className="h-6 w-6 text-steel/60" />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    void handleLogoFile(file)
                  }}
                />
                <Button
                  type="button"
                  variant="admin-secondary"
                  shape="rounded"
                  size="sm"
                  loading={uploading}
                  onClick={() => logoInputRef.current?.click()}
                >
                  <UploadIcon className="h-4 w-4" />
                  {uploading ? t('adminProcessing') : t('adminUploadLogo')}
                </Button>
                {form.logoUrl && (
                  <Button
                    type="button"
                    variant="admin-danger"
                    shape="rounded"
                    size="sm"
                    disabled={uploading}
                    onClick={() => setField('logoUrl', '')}
                  >
                    <XIcon className="h-4 w-4" />
                    {t('adminRemove')}
                  </Button>
                )}
              </div>
            </div>
            <Input
              variant="admin"
              label={t('adminLogoUrl')}
              type="url"
              className="mt-3"
              value={form.logoUrl}
              onChange={(event) => setField('logoUrl', event.target.value)}
              error={fieldErrors.logoUrl}
              placeholder="https://…"
            />
          </div>
        </div>
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SparklesIcon className="h-4 w-4 text-steel" />
            <div>
              <h2 className="font-display text-lg font-semibold text-navy">
                {t('adminStoreMascot')}
              </h2>
              <p className="mt-0.5 text-xs text-steel">
                {t('adminStoreMascotHint')}
              </p>
            </div>
          </div>
          <Badge tone={form.mascotEnabled ? 'success' : 'warning'}>
            {form.mascotEnabled ? t('adminVisible') : t('adminHidden')}
          </Badge>
        </div>

        <div className="mt-4 space-y-4">
          <SettingToggle
            checked={form.mascotEnabled}
            onChange={(checked) => setField('mascotEnabled', checked)}
            label={t('adminShowMascot')}
            description={t('adminShowMascotHint')}
          />
          {form.mascotEnabled && (
            <div>
              <p className="mb-2 block text-[0.8rem] font-semibold text-navy">
                {t('adminMascotStyle')}
              </p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {MASCOT_PACKS.map((pack) => {
                  const selected = form.mascotPack === pack.id
                  const preview = mascotPreview(pack.id)
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setField('mascotPack', pack.id)}
                      className={cn(
                        'admin-mascot-card flex flex-col items-center gap-1.5 rounded-lg border p-2 text-[0.68rem] font-semibold transition',
                        selected
                          ? 'admin-mascot-selected border-brand bg-brand/10 text-brand'
                          : 'border-edge bg-frost/20 text-steel hover:border-brand/40',
                      )}
                    >
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-paper">
                        {preview && <img src={preview} alt="" className="h-10 w-10 object-contain" />}
                      </span>
                      {pack.label}
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-xs leading-5 text-steel">
                {t('adminMascotStyleHint')}
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm lg:col-span-2">
        <div className="flex items-center gap-2">
          <SparklesIcon className="h-4 w-4 text-steel" />
          <div>
            <h2 className="font-display text-lg font-semibold text-navy">
              {t('adminStoreFont')}
            </h2>
            <p className="mt-0.5 text-xs text-steel">
              {t('adminStoreFontHint')}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <p className="mb-2 block text-[0.8rem] font-semibold text-navy">
            {t('adminFontScope')}
          </p>
          <div className="grid max-w-md grid-cols-2 gap-2">
            {(['all', 'titles'] as const).map((scope) => {
              const isSelected = selectedScope === scope
              return (
                <button
                  key={scope}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setField('fontScope', scope)}
                  className={cn(
                    'admin-mascot-card rounded-lg border px-3 py-2 text-[0.78rem] font-semibold transition',
                    isSelected
                      ? 'admin-mascot-selected border-brand bg-brand/10 text-brand'
                      : 'border-edge bg-frost/20 text-steel hover:border-brand/40',
                  )}
                >
                  {t(scope === 'all' ? 'adminFontScopeAll' : 'adminFontScopeTitles')}
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-xs leading-5 text-steel">
            {t('adminFontScopeHint')}
          </p>
        </div>

        <div
          dir={isArabic ? 'rtl' : 'ltr'}
          style={previewVars}
          className="mt-4 rounded-lg border border-edge bg-ice/60 p-3 text-start"
        >
          <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-steel">
            {t('adminFontPreview')}
          </p>
          <p
            className="mt-1.5 text-lg font-bold text-navy"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {isArabic ? 'عنوان المتجر الجميل' : 'Your Beautiful Storefront'}
          </p>
          <p
            className="mt-1 text-xs leading-5 text-steel"
            style={{ fontFamily: 'var(--font-sans)' }}
          >
            {isArabic
              ? 'نص وصفي للمنتجات والتفاصيل اليومية'
              : 'Product descriptions and everyday store copy'}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {STORE_FONT_FAMILIES.map((preset) => {
            const isSelected = selectedFont === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setField('fontFamily', preset.id)}
                className={cn(
                  'admin-mascot-card flex flex-col items-start gap-2 rounded-lg border p-3 text-start transition',
                  isSelected
                    ? 'admin-mascot-selected border-brand bg-brand/10 text-brand'
                    : 'border-edge bg-frost/20 text-steel hover:border-brand/40',
                )}
              >
                <span className="text-[0.78rem] font-semibold leading-snug">
                  {t(preset.labelKey)}
                </span>
                <span
                  dir={isArabic ? 'rtl' : 'ltr'}
                  className="text-xl leading-tight text-navy"
                  style={{ fontFamily: isArabic ? preset.arabic : preset.enBody }}
                >
                  {isArabic ? 'أأ بج د' : 'Aa Bb Cc'}
                </span>
                <span className="text-[0.65rem] text-steel">{t('adminFontPreview')}</span>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
