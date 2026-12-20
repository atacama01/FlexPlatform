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
import {
  DEFAULT_STORE_THEME,
  isHexColor,
  normalizeHexColor,
} from '../../../lib/storeTheme'
import { cn } from '../../../lib/utils'
import { SettingToggle, useSettingsForm } from './form'

const mascotPreviews = import.meta.glob('../../../assets/*/svg/idle.svg', {
  eager: true,
  import: 'default',
}) as Record<string, string>

function mascotPreview(pack: string): string | undefined {
  return mascotPreviews[`../../../assets/${pack}/svg/idle.svg`]
}

export function CustomizationTab() {
  const {
    form,
    setField,
    fieldErrors,
    uploading,
    logoInputRef,
    handleLogoFile,
  } = useSettingsForm()

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <StoreIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            Storefront identity
          </h2>
        </div>

        <div className="mt-4 space-y-4">
          <Input
            variant="admin"
            label="Store name"
            required
            maxLength={120}
            value={form.storeName}
            onChange={(event) => setField('storeName', event.target.value)}
            error={fieldErrors.storeName}
          />
          <Textarea
            variant="admin"
            label="Short description"
            maxLength={2000}
            rows={4}
            value={form.storeDescription}
            onChange={(event) => setField('storeDescription', event.target.value)}
            error={fieldErrors.storeDescription}
            hint="Shown on the home page and footer. Keep it short and personal."
          />

          <div>
            <p className="mb-1.5 block text-[0.8rem] font-semibold text-navy">
              Store colors
            </p>
            <p className="mb-3 text-xs leading-5 text-steel">
              Pick a color or paste a hex code such as #FFC0CB. Primary drives buttons and main brand elements, secondary supports surfaces, and the extra color is used sparingly for highlights (about 10%). Dark mode adapts automatically from the same colors.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {([
                { key: 'themePrimaryColor', label: 'Primary color', hint: 'Main brand & buttons' },
                { key: 'themeSecondaryColor', label: 'Secondary color', hint: 'Surfaces & support' },
                { key: 'themeAccentColor', label: 'Extra accent', hint: 'Highlights (~10%)' },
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
                      aria-label={`${item.label} hex code`}
                    />
                  </div>
                  {fieldErrors[item.key] && <p className="mt-2 text-xs text-danger">{fieldErrors[item.key]}</p>}
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-edge bg-ice/50 px-3 py-2">
              <span className="text-[0.68rem] font-semibold text-steel">Preview:</span>
              <span className="admin-swatch-dot h-5 w-5 rounded-full border border-edge" style={{ backgroundColor: form.themePrimaryColor }} />
              <span className="admin-swatch-dot h-5 w-5 rounded-full border border-edge" style={{ backgroundColor: form.themeSecondaryColor }} />
              <span className="admin-swatch-dot h-5 w-5 rounded-full border border-edge" style={{ backgroundColor: form.themeAccentColor }} />
              <span className="ml-auto text-[0.68rem] text-steel">Applied on the storefront after save.</span>
            </div>
          </div>

          <div>
            <p className="mb-1.5 block text-[0.8rem] font-semibold text-navy">
              Store logo
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-edge bg-frost/30">
                {form.logoUrl ? (
                  <img
                    src={form.logoUrl}
                    alt="Store logo preview"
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
                  {uploading ? 'Processing…' : 'Upload logo'}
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
                    Remove
                  </Button>
                )}
              </div>
            </div>
            <Input
              variant="admin"
              label="Or use a logo URL"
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
                Store mascot
              </h2>
              <p className="mt-0.5 text-xs text-steel">
                A small companion that reacts while customers browse.
              </p>
            </div>
          </div>
          <Badge tone={form.mascotEnabled ? 'success' : 'warning'}>
            {form.mascotEnabled ? 'Visible' : 'Hidden'}
          </Badge>
        </div>

        <div className="mt-4 space-y-4">
          <SettingToggle
            checked={form.mascotEnabled}
            onChange={(checked) => setField('mascotEnabled', checked)}
            label="Show mascot"
            description="Turn off to remove the mascot from the entire storefront."
          />
          {form.mascotEnabled && (
            <div>
              <p className="mb-2 block text-[0.8rem] font-semibold text-navy">
                Mascot style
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
                The chosen style applies after saving. The mascot keeps its reactions and animations.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
