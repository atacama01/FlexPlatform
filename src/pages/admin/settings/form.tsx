import {
  createContext,
  useContext,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { useStoreSettingsContext } from '../../../context/StoreSettingsContext'
import { useToast } from '../../../context/ToastContext'
import { databaseErrorMessage, errorMessage } from '../../../lib/errors'
import { normalizeMascotPack } from '../../../lib/mascot'
import { normalizeStoreFont, normalizeStoreFontScope } from '../../../lib/storeFonts'
import { supabase } from '../../../lib/supabase'
import { deleteUnreferencedImages, uploadStoreImage } from '../../../lib/storage'
import { resolveDefaultStoreSaveValues } from '../../../lib/storePresentation'
import {
  DEFAULT_STORE_THEME,
  isHexColor,
  normalizeHexColor,
} from '../../../lib/storeTheme'
import { cn } from '../../../lib/utils'
import { adminEmailSchema } from '../../../lib/validation'
import type { Store, StoreSettings } from '../../../types/domain'
import { useStoreLanguage } from '../../../context/StoreLanguageContext'

export interface SettingsFormState {
  storeName: string
  storeDescription: string
  logoUrl: string
  contactPhone: string
  contactEmail: string
  notificationEmail: string
  isOpen: boolean
  closedMessage: string
  homeDeliveryEnabled: boolean
  pickupPointEnabled: boolean
  pickupPointInfo: string
  themePrimaryColor: string
  themeSecondaryColor: string
  themeAccentColor: string
  mascotEnabled: boolean
  mascotPack: string
  fontFamily: string
  fontScope: string
}

export function formFromSettings(
  settings: StoreSettings,
  store: Store | null,
): SettingsFormState {
  return {
    storeName: settings.store_name,
    storeDescription: settings.store_description,
    logoUrl: settings.logo_url || '',
    contactPhone: settings.contact_phone || '',
    contactEmail: settings.contact_email || '',
    notificationEmail: settings.notification_email || '',
    isOpen: settings.is_open,
    closedMessage: settings.closed_message,
    homeDeliveryEnabled: settings.home_delivery_enabled,
    pickupPointEnabled: settings.pickup_point_enabled,
    pickupPointInfo: settings.pickup_point_info || '',
    themePrimaryColor: normalizeHexColor(store?.theme_primary_color, DEFAULT_STORE_THEME.primary),
    themeSecondaryColor: normalizeHexColor(store?.theme_secondary_color, DEFAULT_STORE_THEME.secondary),
    themeAccentColor: normalizeHexColor(store?.theme_accent_color, DEFAULT_STORE_THEME.accent),
    mascotEnabled: store?.mascot_enabled !== false,
    mascotPack: normalizeMascotPack(store?.mascot_pack),
    fontFamily: normalizeStoreFont(store?.font_family),
    fontScope: normalizeStoreFontScope(store?.font_scope),
  }
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

type FieldErrors = Partial<Record<keyof SettingsFormState, string>>

interface SettingsFormContextValue {
  form: SettingsFormState
  setField: <K extends keyof SettingsFormState>(
    key: K,
    value: SettingsFormState[K],
  ) => void
  fieldErrors: FieldErrors
  formError: string | null
  saving: boolean
  uploading: boolean
  logoInputRef: React.RefObject<HTMLInputElement | null>
  handleLogoFile: (file: File | undefined) => Promise<void>
  save: () => Promise<void>
  handleSubmit: (event: FormEvent<HTMLFormElement>) => void
}

const SettingsFormContext = createContext<SettingsFormContextValue | null>(null)

export function SettingsFormProvider({
  settings,
  store,
  storeId,
  children,
}: {
  settings: StoreSettings
  store: Store | null
  storeId: string
  children: ReactNode
}) {
  const { t } = useStoreLanguage()
  const { refresh, sourceStore, sourceSettings } = useStoreSettingsContext()
  const { showToast } = useToast()
  const [form, setForm] = useState<SettingsFormState>(() =>
    formFromSettings(settings, store),
  )
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [replacedLogo, setReplacedLogo] = useState<string | null>(null)
  const logoInputRef = useRef<HTMLInputElement>(null)

  const setField = <K extends keyof SettingsFormState>(
    key: K,
    value: SettingsFormState[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }))
    setFieldErrors((current) => ({ ...current, [key]: undefined }))
    setFormError(null)
  }

  const handleLogoFile = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const url = await uploadStoreImage(file, 'branding', { storeId })
      if (form.logoUrl && form.logoUrl !== url) setReplacedLogo(form.logoUrl)
      setField('logoUrl', url)
      showToast(t('adminLogoUploaded'))
    } catch (uploadError) {
      showToast(errorMessage(uploadError), 'error')
    } finally {
      setUploading(false)
    }
  }

  const save = async () => {
    setFormError(null)

    const nextErrors: FieldErrors = {}
    const storeName = form.storeName.trim()
    const storeDescription = form.storeDescription.trim()
    const contactPhone = form.contactPhone.trim()
    const contactEmail = form.contactEmail.trim()
    const notificationEmail = form.notificationEmail.trim()
    const closedMessage = form.closedMessage.trim()
    const pickupInfo = form.pickupPointInfo.trim()
    const logoUrl = form.logoUrl.trim()
    const themePrimaryColor = normalizeHexColor(form.themePrimaryColor, '')
    const themeSecondaryColor = normalizeHexColor(form.themeSecondaryColor, '')
    const themeAccentColor = normalizeHexColor(form.themeAccentColor, '')

    if (storeName.length < 1 || storeName.length > 120) {
      nextErrors.storeName = t('adminStoreNameLength')
    }
    if (storeDescription.length > 2000) {
      nextErrors.storeDescription = t('adminDescriptionLength')
    }
    if (closedMessage.length > 1000) {
      nextErrors.closedMessage = t('adminClosedMessageLength')
    }
    if (contactPhone.length > 40) {
      nextErrors.contactPhone = t('adminPhoneLength')
    }
    if (!adminEmailSchema.safeParse(contactEmail).success) {
      nextErrors.contactEmail = t('adminValidEmailEmpty')
    }
    if (!adminEmailSchema.safeParse(notificationEmail).success) {
      nextErrors.notificationEmail = t('adminValidEmailEmpty')
    }
    if (pickupInfo.length > 1000) {
      nextErrors.pickupPointInfo = t('adminPickupLength')
    }
    if (form.pickupPointEnabled && pickupInfo.length === 0) {
      nextErrors.pickupPointInfo = t('adminPickupRequired')
    }
    if (logoUrl && !isHttpUrl(logoUrl)) {
      nextErrors.logoUrl = t('adminLogoUrlInvalid')
    }
    if (!isHexColor(form.themePrimaryColor)) nextErrors.themePrimaryColor = t('adminPrimaryColorInvalid')
    if (!isHexColor(form.themeSecondaryColor)) nextErrors.themeSecondaryColor = t('adminSecondaryColorInvalid')
    if (!isHexColor(form.themeAccentColor)) nextErrors.themeAccentColor = t('adminAccentColorInvalid')

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      setFormError(t('adminSettingsSaveFailed'))
      return
    }

    const savedIdentity = resolveDefaultStoreSaveValues(
      sourceStore ?? store,
      {
        storeName: sourceStore?.name ?? store?.name ?? null,
        settingsStoreName: sourceSettings?.store_name ?? settings.store_name,
        settingsStoreDescription: sourceSettings?.store_description ?? settings.store_description,
      },
      storeName,
      storeDescription,
    )

    setSaving(true)
    const [{ error: updateError }, { error: storeError }] = await Promise.all([
      supabase
        .from('store_settings')
        .update({
          store_name: savedIdentity.storeName,
          store_description: savedIdentity.storeDescription,
          logo_url: logoUrl || null,
          contact_phone: contactPhone || null,
          contact_email: contactEmail || null,
          notification_email: notificationEmail || null,
          is_open: form.isOpen,
          closed_message: closedMessage,
          home_delivery_enabled: form.homeDeliveryEnabled,
          pickup_point_enabled: form.pickupPointEnabled,
          pickup_point_info: pickupInfo || null,
          cash_on_delivery_enabled: true,
        })
        .eq('store_id', storeId),
      supabase
        .from('stores')
        .update({
          name: savedIdentity.storeName,
          theme_primary_color: themePrimaryColor,
          theme_secondary_color: themeSecondaryColor,
          theme_accent_color: themeAccentColor,
          accent_color: themePrimaryColor,
          mascot_enabled: form.mascotEnabled,
          mascot_pack: normalizeMascotPack(form.mascotPack),
          font_family: normalizeStoreFont(form.fontFamily),
          font_scope: normalizeStoreFontScope(form.fontScope),
        })
        .eq('id', storeId),
    ])
    setSaving(false)

    const saveError = updateError || storeError
    if (saveError) {
      const message = databaseErrorMessage(saveError.message)
      setFormError(message)
      showToast(message, 'error')
      return
    }

    if (replacedLogo) {
      void deleteUnreferencedImages(storeId, [replacedLogo])
        .then(() => setReplacedLogo(null))
        .catch((cleanupError: unknown) => {
          console.warn('Could not remove the replaced logo image.', cleanupError)
        })
    }

    showToast(t('adminStoreSettingsSaved'))
    refresh()
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void save()
  }

  return (
    <SettingsFormContext.Provider
      value={{
        form,
        setField,
        fieldErrors,
        formError,
        saving,
        uploading,
        logoInputRef,
        handleLogoFile,
        save,
        handleSubmit,
      }}
    >
      {children}
    </SettingsFormContext.Provider>
  )
}

export function useSettingsForm(): SettingsFormContextValue {
  const context = useContext(SettingsFormContext)
  if (!context) {
    throw new Error('useSettingsForm must be used inside SettingsFormProvider')
  }
  return context
}

export function SettingToggle({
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
