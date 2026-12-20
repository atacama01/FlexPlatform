import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Input, Textarea } from '../../components/ui/Fields'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import {
  CheckIcon,
  CreditCardIcon,
  ImageIcon,
  LockIcon,
  SparklesIcon,
  StoreIcon,
  TruckIcon,
  UploadIcon,
  XIcon,
} from '../../components/ui/icons'
import { useAuth } from '../../context/AuthContext'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useToast } from '../../context/ToastContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { databaseErrorMessage, errorMessage } from '../../lib/errors'
import { supabase } from '../../lib/supabase'
import { uploadStoreImage } from '../../lib/storage'
import { cn } from '../../lib/utils'
import { adminEmailSchema } from '../../lib/validation'
import { DEFAULT_STORE_THEME, isHexColor, normalizeHexColor } from '../../lib/storeTheme'
import { MASCOT_PACKS, normalizeMascotPack } from '../../lib/mascot'

interface SettingsFormState {
  storeName: string
  storeDescription: string
  logoUrl: string
  contactPhone: string
  contactEmail: string
  isOpen: boolean
  closedMessage: string
  homeDeliveryEnabled: boolean
  pickupPointEnabled: boolean
  pickupPointInfo: string
  cashOnDeliveryEnabled: boolean
  themePrimaryColor: string
  themeSecondaryColor: string
  themeAccentColor: string
  mascotEnabled: boolean
  mascotPack: string
}

const emptyForm: SettingsFormState = {
  storeName: '',
  storeDescription: '',
  logoUrl: '',
  contactPhone: '',
  contactEmail: '',
  isOpen: true,
  closedMessage: '',
  homeDeliveryEnabled: false,
  pickupPointEnabled: false,
  pickupPointInfo: '',
  cashOnDeliveryEnabled: false,
  themePrimaryColor: DEFAULT_STORE_THEME.primary,
  themeSecondaryColor: DEFAULT_STORE_THEME.secondary,
  themeAccentColor: DEFAULT_STORE_THEME.accent,
  mascotEnabled: true,
  mascotPack: 'flexy',
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

const mascotPreviews = import.meta.glob('../../assets/*/svg/idle.svg', {
  eager: true,
  import: 'default',
}) as Record<string, string>

function mascotPreview(pack: string): string | undefined {
  return mascotPreviews[`../../assets/${pack}/svg/idle.svg`]
}

function SettingToggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description: string
  disabled?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-edge p-3.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-navy">{label}</p>
        <p className="mt-0.5 text-xs leading-5 text-steel">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border px-0.5 transition-colors disabled:opacity-50',
          checked
            ? 'border-brand-surface bg-brand-surface'
            : 'border-edge bg-frost',
        )}
      >
        <span
          className={cn(
            'h-5 w-5 rounded-full bg-paper shadow transition-transform',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        />
      </button>
    </div>
  )
}

export function SettingsPage() {
  useDocumentTitle('Store settings')
  const {
    settings,
    store,
    storeId,
    loading,
    error,
    refresh,
  } = useStoreSettingsContext()
  const { user, profile } = useAuth()
  const { showToast } = useToast()
  const [form, setForm] = useState<SettingsFormState>(emptyForm)
  const [initialized, setInitialized] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof SettingsFormState, string>>
  >({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!settings) return
    setForm({
      storeName: settings.store_name,
      storeDescription: settings.store_description,
      logoUrl: settings.logo_url || '',
      contactPhone: settings.contact_phone || '',
      contactEmail: settings.contact_email || '',
      isOpen: settings.is_open,
      closedMessage: settings.closed_message,
      homeDeliveryEnabled: settings.home_delivery_enabled,
      pickupPointEnabled: settings.pickup_point_enabled,
      pickupPointInfo: settings.pickup_point_info || '',
      cashOnDeliveryEnabled: settings.cash_on_delivery_enabled,
      themePrimaryColor: normalizeHexColor(store?.theme_primary_color, DEFAULT_STORE_THEME.primary),
      themeSecondaryColor: normalizeHexColor(store?.theme_secondary_color, DEFAULT_STORE_THEME.secondary),
      themeAccentColor: normalizeHexColor(store?.theme_accent_color, DEFAULT_STORE_THEME.accent),
      mascotEnabled: store?.mascot_enabled !== false,
      mascotPack: normalizeMascotPack(store?.mascot_pack),
    })
    setFieldErrors({})
    setFormError(null)
    setInitialized(true)
  }, [settings, store])

  const setField = <K extends keyof SettingsFormState>(
    key: K,
    value: SettingsFormState[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }))
    setFieldErrors((current) => ({ ...current, [key]: undefined }))
    setFormError(null)
  }

  const handleLogo = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const url = await uploadStoreImage(file, 'branding', { storeId: storeId ?? '' })
      setField('logoUrl', url)
      showToast('Logo uploaded. Save changes to publish it.')
    } catch (uploadError) {
      showToast(errorMessage(uploadError), 'error')
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    const nextErrors: Partial<Record<keyof SettingsFormState, string>> = {}
    const storeName = form.storeName.trim()
    const storeDescription = form.storeDescription.trim()
    const contactPhone = form.contactPhone.trim()
    const contactEmail = form.contactEmail.trim()
    const closedMessage = form.closedMessage.trim()
    const pickupInfo = form.pickupPointInfo.trim()
    const logoUrl = form.logoUrl.trim()
    const themePrimaryColor = normalizeHexColor(form.themePrimaryColor, '')
    const themeSecondaryColor = normalizeHexColor(form.themeSecondaryColor, '')
    const themeAccentColor = normalizeHexColor(form.themeAccentColor, '')

    if (storeName.length < 1 || storeName.length > 120) {
      nextErrors.storeName = 'Enter a store name between 1 and 120 characters.'
    }
    if (storeDescription.length > 2000) {
      nextErrors.storeDescription = 'Description must be 2000 characters or fewer.'
    }
    if (closedMessage.length > 1000) {
      nextErrors.closedMessage = 'Closed message must be 1000 characters or fewer.'
    }
    if (contactPhone.length > 40) {
      nextErrors.contactPhone = 'Phone number must be 40 characters or fewer.'
    }
    if (!adminEmailSchema.safeParse(contactEmail).success) {
      nextErrors.contactEmail = 'Enter a valid email address or leave it empty.'
    }
    if (pickupInfo.length > 1000) {
      nextErrors.pickupPointInfo = 'Pickup instructions must be 1000 characters or fewer.'
    }
    if (form.pickupPointEnabled && pickupInfo.length === 0) {
      nextErrors.pickupPointInfo = 'Add pickup instructions before enabling pickup delivery.'
    }
    if (logoUrl && !isHttpUrl(logoUrl)) {
      nextErrors.logoUrl = 'Enter a valid http(s) logo URL, or upload an image.'
    }
    if (!isHexColor(form.themePrimaryColor)) nextErrors.themePrimaryColor = 'Choose a valid primary color.'
    if (!isHexColor(form.themeSecondaryColor)) nextErrors.themeSecondaryColor = 'Choose a valid secondary color.'
    if (!isHexColor(form.themeAccentColor)) nextErrors.themeAccentColor = 'Choose a valid accent color.'

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      setFormError('Review the highlighted fields before saving.')
      return
    }

    setSaving(true)
    const [{ error: updateError }, { error: storeError }] = await Promise.all([
      supabase
        .from('store_settings')
        .update({
          store_name: storeName,
          store_description: storeDescription,
          logo_url: logoUrl || null,
          contact_phone: contactPhone || null,
          contact_email: contactEmail || null,
          is_open: form.isOpen,
          closed_message: closedMessage,
          home_delivery_enabled: form.homeDeliveryEnabled,
          pickup_point_enabled: form.pickupPointEnabled,
          pickup_point_info: pickupInfo || null,
          cash_on_delivery_enabled: form.cashOnDeliveryEnabled,
        })
        .eq('store_id', storeId ?? ''),
      supabase
        .from('stores')
        .update({
          name: storeName,
          theme_primary_color: themePrimaryColor,
          theme_secondary_color: themeSecondaryColor,
          theme_accent_color: themeAccentColor,
          accent_color: themePrimaryColor,
          mascot_enabled: form.mascotEnabled,
          mascot_pack: normalizeMascotPack(form.mascotPack),
        })
        .eq('id', storeId ?? ''),
    ])
    setSaving(false)

    const saveError = updateError || storeError
    if (saveError) {
      const message = databaseErrorMessage(saveError.message)
      setFormError(message)
      showToast(message, 'error')
      return
    }

    showToast('Store settings saved.')
    refresh()
  }

  if (loading && !settings) {
    return (
      <div>
        <Skeleton className="h-8 w-56 rounded-lg bg-frost" />
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-xl bg-frost" />
          <Skeleton className="h-72 rounded-xl bg-frost" />
        </div>
      </div>
    )
  }

  if (error && !settings) {
    return (
      <div>
        <Alert tone="error" title="Store settings could not be loaded">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      </div>
    )
  }

  if (!initialized) {
    return (
      <div>
        <Skeleton className="h-8 w-56 rounded-lg bg-frost" />
        <Skeleton className="mt-6 h-96 rounded-xl bg-frost" />
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        eyebrow="Configuration"
        title="Store settings"
        description="Branding, contact details, opening status, and the delivery and payment options shown at checkout."
        actions={
          <Button
            type="submit"
            form="settings-form"
            variant="admin"
            shape="rounded"
            size="sm"
            loading={saving}
          >
            <CheckIcon className="h-4 w-4" />
            Save settings
          </Button>
        }
      />

      {error && (
        <Alert tone="warning" className="mt-5" title="Latest settings could not be refreshed">
          {error}
        </Alert>
      )}

      <form
        id="settings-form"
        onSubmit={handleSubmit}
        noValidate
        className="mt-6 grid items-start gap-5 lg:grid-cols-2"
      >
        <div className="space-y-5">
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
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        void handleLogo(file)
                      }}
                    />
                    <Button
                      type="button"
                      variant="admin-secondary"
                      shape="rounded"
                      size="sm"
                      loading={uploading}
                      onClick={() => fileInputRef.current?.click()}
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

          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-navy">
                  Opening status
                </h2>
                <p className="mt-0.5 text-xs text-steel">
                  Closing the store hides checkout but keeps browsing available.
                </p>
              </div>
              <Badge tone={form.isOpen ? 'success' : 'warning'}>
                {form.isOpen ? 'Open' : 'Closed'}
              </Badge>
            </div>

            <div className="mt-4 space-y-4">
              <SettingToggle
                checked={form.isOpen}
                onChange={(checked) => setField('isOpen', checked)}
                label="Accept orders"
                description="When off, customers can browse but cannot place an order."
              />
              <Textarea
                variant="admin"
                label="Closed message"
                rows={3}
                maxLength={1000}
                value={form.closedMessage}
                onChange={(event) => setField('closedMessage', event.target.value)}
                error={fieldErrors.closedMessage}
                hint="Shown in the banner while the store is closed."
                placeholder="We are taking a short break and will be back soon."
              />
            </div>
          </section>

          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <StoreIcon className="h-4 w-4 text-steel" />
              <h2 className="font-display text-lg font-semibold text-navy">
                Contact details
              </h2>
            </div>
            <div className="mt-4 space-y-4">
              <Input
                variant="admin"
                label="Phone number"
                type="tel"
                maxLength={40}
                value={form.contactPhone}
                onChange={(event) => setField('contactPhone', event.target.value)}
                error={fieldErrors.contactPhone}
                placeholder="05 00 00 00 00"
                hint="Shown in the footer and on the payment page."
              />
              <Input
                variant="admin"
                label="Email address"
                type="email"
                maxLength={254}
                value={form.contactEmail}
                onChange={(event) => setField('contactEmail', event.target.value)}
                error={fieldErrors.contactEmail}
                placeholder="hello@example.com"
              />
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <TruckIcon className="h-4 w-4 text-steel" />
              <h2 className="font-display text-lg font-semibold text-navy">
                Delivery methods
              </h2>
            </div>
            <div className="mt-4 space-y-3">
              <SettingToggle
                checked={form.homeDeliveryEnabled}
                onChange={(checked) => setField('homeDeliveryEnabled', checked)}
                label="Home delivery"
                description="Offer delivery to the customer's address."
              />
              <SettingToggle
                checked={form.pickupPointEnabled}
                onChange={(checked) => setField('pickupPointEnabled', checked)}
                label="Pickup point"
                description="Offer collection from a point you arrange."
              />
              <Textarea
                variant="admin"
                label="Pickup instructions"
                rows={4}
                maxLength={1000}
                value={form.pickupPointInfo}
                onChange={(event) => setField('pickupPointInfo', event.target.value)}
                error={fieldErrors.pickupPointInfo}
                hint="Required when pickup is enabled. Shown at checkout and on the order."
                placeholder="Pickup is available from the shop at 12 Rue… Monday to Saturday, 9:00–17:00."
              />
            </div>
            <div className="mt-4 rounded-lg bg-frost/30 px-3 py-2.5">
              <p className="text-xs leading-5 text-steel">
                Fees are configured per wilaya in{' '}
                <Link to="/admin/shipping" className="font-semibold text-brand hover:underline">
                  Shipping rates
                </Link>
                . A method is only offered where a fee exists.
              </p>
            </div>
          </section>

          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <CreditCardIcon className="h-4 w-4 text-steel" />
              <h2 className="font-display text-lg font-semibold text-navy">
                Payment
              </h2>
            </div>
            <div className="mt-4 space-y-3">
              <SettingToggle
                checked={form.cashOnDeliveryEnabled}
                onChange={(checked) => setField('cashOnDeliveryEnabled', checked)}
                label="Cash on delivery"
                description="Let customers pay the delivery agent when the order arrives."
              />
              <div className="rounded-lg border border-edge p-3.5">
                <p className="text-sm font-semibold text-navy">
                  Manual bank transfer
                </p>
                <p className="mt-0.5 text-xs leading-5 text-steel">
                  Managed from the payments page. It is offered only when the public
                  page is enabled and at least one method is published.
                </p>
                <Link
                  to="/admin/payments"
                  className="mt-2 inline-flex text-xs font-semibold text-brand hover:underline"
                >
                  Manage payment methods and QR code
                </Link>
              </div>
            </div>
          </section>

          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <LockIcon className="h-4 w-4 text-steel" />
              <h2 className="font-display text-lg font-semibold text-navy">
                Seller account
              </h2>
            </div>
            <div className="mt-4 rounded-lg bg-frost/30 p-3.5 text-sm">
              <p className="font-semibold text-navy">
                {profile?.full_name || 'Seller'}
              </p>
              <p className="mt-0.5 break-all text-xs text-steel">{user?.email}</p>
              <Badge tone="brand" className="mt-2">
                Dashboard access
              </Badge>
            </div>
            <p className="mt-3 text-xs leading-5 text-steel">
              Passwords and account recovery are managed in Supabase Authentication.
              There is no public registration.
            </p>
          </section>

          {formError && <Alert tone="error">{formError}</Alert>}

          <div className="flex flex-col gap-2">
            <Button type="submit" variant="admin" shape="rounded" fullWidth loading={saving}>
              <CheckIcon className="h-4 w-4" />
              {saving ? 'Saving…' : 'Save settings'}
            </Button>
            <p className="text-center text-[0.68rem] leading-5 text-steel">
              Changes take effect on the storefront immediately after saving.
            </p>
          </div>
        </div>
      </form>
    </div>
  )
}
