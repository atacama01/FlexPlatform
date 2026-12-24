import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import {
  CheckIcon,
  DownloadIcon,
  RefreshIcon,
  SearchIcon,
  SettingsIcon,
  TruckIcon,
  UploadIcon,
  XIcon,
} from '../../components/ui/icons'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useToast } from '../../context/ToastContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { brandSlug } from '../../config/brand'
import {
  buildShippingCsv,
  decodeCsvBytes,
  feeCellsFromRates,
  parseShippingCsv,
} from '../../lib/csv'
import { errorMessage } from '../../lib/errors'
import { supabase } from '../../lib/supabase'
import { cn, foldText } from '../../lib/utils'
import { parseNonNegativeInteger } from '../../lib/validation'
import type { ShippingRate } from '../../types/domain'
import { useStoreLanguage, type TranslationKey } from '../../context/StoreLanguageContext'

const MAX_FEE = 1000000

interface FeePair {
  home: string
  pickup: string
}

interface FeeErrors {
  home?: string
  pickup?: string
}

interface ImportResult {
  tone: 'success' | 'warning' | 'error'
  title: string
  messages: string[]
}

async function loadShippingRates(storeId: string | null): Promise<ShippingRate[]> {
  const { data, error } = await supabase
    .from('shipping_rates')
    .select('*')
    .eq('store_id', storeId ?? '')
    .order('wilaya_code', { ascending: true })

  if (error) throw new Error(error.message)
  return (data || []) as ShippingRate[]
}

function valuesFromRates(rates: ShippingRate[]): Record<number, FeePair> {
  const next: Record<number, FeePair> = {}
  for (const rate of rates) {
    next[rate.wilaya_code] = {
      home: rate.home_fee_dzd === null ? '' : String(rate.home_fee_dzd),
      pickup: rate.pickup_fee_dzd === null ? '' : String(rate.pickup_fee_dzd),
    }
  }
  return next
}

function parseFee(
  raw: string,
  label: string,
  t: (key: TranslationKey, values?: Record<string, string | number>) => string,
): { value: number | null; error: string | null } {
  const parsed = parseNonNegativeInteger(raw, label)
  if (parsed.error) return parsed
  if (parsed.value !== null && parsed.value > MAX_FEE) {
    return {
      value: null,
      error: t('adminFeeTooHigh', { field: label, max: MAX_FEE.toLocaleString('en-US') }),
    }
  }
  return parsed
}

export function ShippingPage() {
  const { t } = useStoreLanguage()
  useDocumentTitle(t('adminShipping'))
  const { settings, storeId } = useStoreSettingsContext()
  const { showToast } = useToast()
  const { data, loading, error, refresh } = useAsyncData(
    () => loadShippingRates(storeId),
    [storeId],
  )
  const [values, setValues] = useState<Record<number, FeePair>>({})
  const [errors, setErrors] = useState<Record<number, FeeErrors>>({})
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const [initialized, setInitialized] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!data) return
    setValues(valuesFromRates(data))
    setErrors({})
    setInitialized(true)
  }, [data])

  const rates = useMemo(() => data || [], [data])

  const changed = useMemo(() => {
    return rates.filter((rate) => {
      const current = values[rate.wilaya_code]
      if (!current) return false
      const original: FeePair = {
        home: rate.home_fee_dzd === null ? '' : String(rate.home_fee_dzd),
        pickup: rate.pickup_fee_dzd === null ? '' : String(rate.pickup_fee_dzd),
      }
      return current.home !== original.home || current.pickup !== original.pickup
    })
  }, [rates, values])

  const configuredCount = rates.filter(
    (rate) => rate.home_fee_dzd !== null || rate.pickup_fee_dzd !== null,
  ).length
  const homeConfiguredCount = rates.filter((rate) => rate.home_fee_dzd !== null).length
  const pickupConfiguredCount = rates.filter((rate) => rate.pickup_fee_dzd !== null).length

  const filtered = useMemo(() => {
    const term = foldText(search)
    if (!term) return rates
    return rates.filter(
      (rate) =>
        foldText(rate.wilaya_name).includes(term) ||
        String(rate.wilaya_code) === term ||
        String(rate.wilaya_code).padStart(2, '0') === term,
    )
  }, [rates, search])

  const setFee = (code: number, field: keyof FeePair, value: string) => {
    setValues((current) => ({
      ...current,
      [code]: {
        home: current[code]?.home ?? '',
        pickup: current[code]?.pickup ?? '',
        [field]: value,
      },
    }))
    setErrors((current) => ({
      ...current,
      [code]: { ...current[code], [field]: undefined },
    }))
    setSaveError(null)
  }

  const handleReset = () => {
    if (!data) return
    setValues(valuesFromRates(data))
    setErrors({})
    setSaveError(null)
    setImportResult(null)
  }

  const handleDownloadCsv = () => {
    if (rates.length === 0) return
    const csv = buildShippingCsv(
      rates,
      initialized ? values : feeCellsFromRates(rates),
    )
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${brandSlug}-shipping-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
    showToast(t('adminShippingCsvDownloaded'))
  }

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return
    setImportResult(null)
    setSaveError(null)

    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') {
      setImportResult({
        tone: 'error',
        title: t('adminCsvNotImported'),
        messages: [t('adminChooseCsvFile')],
      })
      return
    }
    if (file.size > 1024 * 1024) {
      setImportResult({
        tone: 'error',
        title: t('adminCsvNotImported'),
        messages: [t('adminCsvTooLarge')],
      })
      return
    }

    try {
      const parsed = parseShippingCsv(
        decodeCsvBytes(await file.arrayBuffer()),
        rates,
      )
      if (parsed.updates.length > 0) {
        const updateCodes = new Set(parsed.updates.map((update) => update.code))
        setValues((current) => {
          const next = { ...current }
          for (const update of parsed.updates) {
            next[update.code] = {
              home: update.home === null ? '' : String(update.home),
              pickup: update.pickup === null ? '' : String(update.pickup),
            }
          }
          return next
        })
        setErrors((current) => {
          const next = { ...current }
          for (const code of updateCodes) delete next[code]
          return next
        })
      }

      const messages: string[] = []
      if (parsed.updates.length > 0) {
        messages.push(
          t(parsed.updates.length === 1 ? 'adminShippingRatesLoadedOne' : 'adminShippingRatesLoaded', {
            count: parsed.updates.length,
          }),
        )
      }
      messages.push(...parsed.errors.slice(0, 10))
      if (parsed.errors.length > 10) {
        messages.push(t('adminMoreProblemRows', { count: parsed.errors.length - 10 }))
      }
      messages.push(...parsed.warnings.slice(0, 5))
      if (parsed.warnings.length > 5) {
        messages.push(t('adminMoreNotes', { count: parsed.warnings.length - 5 }))
      }

      setImportResult({
        tone:
          parsed.errors.length > 0
            ? 'error'
            : parsed.warnings.length > 0
              ? 'warning'
              : 'success',
        title:
          parsed.errors.length > 0
            ? t('adminCsvImportedProblems')
            : parsed.warnings.length > 0
              ? t('adminCsvImportedNotes')
              : t('adminCsvImported'),
        messages,
      })
    } catch (importError) {
      setImportResult({
        tone: 'error',
        title: t('adminCsvNotImported'),
        messages: [errorMessage(importError)],
      })
    }
  }

  const handleSave = async () => {
    setSaveError(null)

    if (changed.length === 0) {
      showToast(t('adminNoShippingChanges'), 'info')
      return
    }

    const updates: Array<{
      code: number
      name: string
      home: number | null
      pickup: number | null
    }> = []
    const nextErrors: Record<number, FeeErrors> = {}
    let invalid = false

    for (const rate of changed) {
      const current = values[rate.wilaya_code]
      const home = parseFee(current?.home ?? '', `${rate.wilaya_name} home fee`, t)
      const pickup = parseFee(current?.pickup ?? '', `${rate.wilaya_name} pickup fee`, t)
      if (home.error || pickup.error) {
        invalid = true
        nextErrors[rate.wilaya_code] = {
          home: home.error || undefined,
          pickup: pickup.error || undefined,
        }
      } else {
        updates.push({
          code: rate.wilaya_code,
          name: rate.wilaya_name,
          home: home.value,
          pickup: pickup.value,
        })
      }
    }

    if (invalid) {
      setErrors(nextErrors)
      setSaveError(t('adminShippingSaveError'))
      return
    }

    setSaving(true)
    try {
      for (const update of updates) {
        const { error: updateError } = await supabase
          .from('shipping_rates')
          .update({
            home_fee_dzd: update.home,
            pickup_fee_dzd: update.pickup,
          })
          .eq('store_id', storeId ?? '')
          .eq('wilaya_code', update.code)

        if (updateError) throw new Error(updateError.message)
      }

      showToast(
        t(updates.length === 1 ? 'adminShippingRatesSaved' : 'adminShippingRatesSavedPlural', {
          count: updates.length,
        }),
      )
      refresh()
    } catch (saveFailure) {
      setSaveError(errorMessage(saveFailure))
      refresh()
    } finally {
      setSaving(false)
    }
  }

  if (loading && !data) {
    return (
      <div>
        <Skeleton className="h-8 w-56 rounded-lg bg-frost" />
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-24 rounded-xl bg-frost" />
          ))}
        </div>
        <Skeleton className="mt-6 h-96 rounded-xl bg-frost" />
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        eyebrow={t('adminDelivery')}
        title={t('adminShippingRates')}
        description={t('adminShippingDesc')}
        actions={
          <>
            <Button
              variant="admin-secondary"
              shape="rounded"
              size="sm"
              onClick={handleReset}
              disabled={changed.length === 0 || saving}
            >
              Reset
            </Button>
            <Button
              variant="admin"
              shape="rounded"
              size="sm"
              loading={saving}
              disabled={changed.length === 0}
              onClick={() => void handleSave()}
            >
              <CheckIcon className="h-4 w-4" />
              {changed.length === 0 ? t('adminSaveChanges') : t('adminSaveChangesCount', { count: changed.length })}
            </Button>
          </>
        }
      />

      {error && (
        <Alert tone="error" className="mt-5" title={t('adminShippingLoadError')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              {t('adminTryAgain')}
            </Button>
          </div>
        </Alert>
      )}

      {saveError && (
        <Alert tone="error" className="mt-5" title={t('adminShippingSaveFailed')}>
          {saveError}
        </Alert>
      )}

      {importResult && (
        <Alert
          tone={importResult.tone}
          className="mt-5"
          title={importResult.title}
        >
          <ul className="list-disc space-y-1 ps-4">
            {importResult.messages.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="admin-panel rounded-xl border border-edge bg-paper p-4 shadow-sm">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-steel">
            {t('adminWilayasConfigured')}
          </p>
          <p className="mt-1 font-display text-2xl font-semibold text-navy">
            {configuredCount}
            <span className="text-sm font-normal text-steel/80"> / 69</span>
          </p>
          <p className="mt-1 text-[0.68rem] leading-4 text-steel">
            {t('adminWithOneFee')}
          </p>
        </div>
        <div className="admin-panel rounded-xl border border-edge bg-paper p-4 shadow-sm">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-steel">
            {t('homeDelivery')}
          </p>
          <p className="mt-1 font-display text-2xl font-semibold text-navy">
            {homeConfiguredCount}
            <span className="text-sm font-normal text-steel/80"> wilayas</span>
          </p>
          <p className="mt-1 text-[0.68rem] leading-4 text-steel">
            {settings?.home_delivery_enabled
              ? t('adminEnabledInSettings')
              : t('adminDisabledInSettings')}
          </p>
        </div>
        <div className="admin-panel rounded-xl border border-edge bg-paper p-4 shadow-sm">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-steel">
            {t('pickupPoint')}
          </p>
          <p className="mt-1 font-display text-2xl font-semibold text-navy">
            {pickupConfiguredCount}
            <span className="text-sm font-normal text-steel/80"> wilayas</span>
          </p>
          <p className="mt-1 text-[0.68rem] leading-4 text-steel">
            {settings?.pickup_point_enabled
              ? t('adminEnabledInSettings')
              : t('adminDisabledInSettings')}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 admin-panel rounded-xl border border-edge bg-paper px-4 py-3 shadow-sm xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy">{t('adminCsvShipping')}</p>
          <p className="mt-0.5 text-xs leading-5 text-steel">
            Download all 69 wilayas with the current fees, edit the file, then
            upload it. Only rows in the file change; Save changes is still
            required. Blank fees clear that delivery method.
          </p>
          <div className="mt-2 rounded-lg border border-edge/70 bg-frost/30 px-3 py-2">
            <p className="text-[0.68rem] font-semibold uppercase tracking-wide text-steel">
              {t('adminRequiredColumns')}
            </p>
            <code className="mt-1 block overflow-x-auto whitespace-nowrap rounded bg-paper px-2 py-1 font-mono text-[0.7rem] text-navy">
              wilaya_code,wilaya_name,home_fee_dzd,pickup_fee_dzd
            </code>
            <p className="mt-1 text-[0.68rem] leading-4 text-steel">
              Use the header row exactly as above. Include wilaya_code or
              wilaya_name (code is safest), plus at least one fee column. Fees
              are whole DZD. Excel files saved as CSV UTF-8, comma or semicolon
              separated, are accepted. Downloading the template is the easiest
              starting point.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label={t('adminChooseShippingCsv')}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              void handleImportFile(file)
            }}
          />
          <Button
            variant="admin-secondary"
            shape="rounded"
            size="sm"
            onClick={handleDownloadCsv}
            disabled={!initialized || rates.length === 0}
          >
            <DownloadIcon className="h-4 w-4" />
            {t('adminDownloadCsv')}
          </Button>
          <Button
            variant="admin-secondary"
            shape="rounded"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={!initialized || rates.length === 0}
          >
            <UploadIcon className="h-4 w-4" />
            {t('adminImportCsv')}
          </Button>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 admin-panel rounded-xl border border-edge bg-paper px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-steel">
          Delivery methods are switched on or off globally in{' '}
          <Link
            to="/admin/settings"
            className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
          >
            <SettingsIcon className="h-3.5 w-3.5" />
            {t('adminStoreSettings')}
          </Link>
          {t('adminFeeOnlyWhenEnabled')}
        </p>
        <div className="relative w-full sm:w-64">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-steel/80" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('adminSearchWilaya')}
            aria-label={t('adminSearchWilaya')}
            className="admin-field h-9 pl-9 pr-8 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-steel/80 hover:bg-frost/60 hover:text-navy"
              aria-label={t('adminClearWilayaSearch')}
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 overflow-hidden admin-panel rounded-xl border border-edge bg-paper shadow-sm">
        <div className="hidden grid-cols-[1.4fr_1fr_1fr] gap-4 border-b border-edge bg-frost/30 px-4 py-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-steel sm:grid">
          <span>{t('adminWilaya')}</span>
          <span>{t('adminHomeDeliveryFee')}</span>
          <span>{t('adminPickupPointFee')}</span>
        </div>

        {!initialized ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-12 rounded-lg bg-frost/60" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <TruckIcon className="mx-auto h-6 w-6 text-steel/60" />
            <p className="mt-2 text-sm font-semibold text-navy">{t('adminNoWilayaMatches')}</p>
            <p className="mt-1 text-xs text-steel">{t('adminNoWilayaMatchesHint')}</p>
          </div>
        ) : (
          <ul className="divide-y divide-edge/60">
            {filtered.map((rate) => {
              const current = values[rate.wilaya_code] || { home: '', pickup: '' }
              const rateErrors = errors[rate.wilaya_code] || {}
              return (
                <li
                  key={rate.wilaya_code}
                  className="grid gap-3 px-4 py-3 sm:grid-cols-[1.4fr_1fr_1fr] sm:items-start sm:gap-4"
                >
                  <div className="flex items-center gap-2.5 sm:pt-1.5">
                    <span className="flex h-7 w-8 shrink-0 items-center justify-center rounded-md bg-frost/60 font-mono text-[0.68rem] font-semibold text-steel">
                      {String(rate.wilaya_code).padStart(2, '0')}
                    </span>
                    <span className="text-sm font-medium text-navy">
                      {rate.wilaya_name}
                    </span>
                  </div>

                  <div>
                    <label className="mb-1 block text-[0.65rem] font-semibold uppercase tracking-wide text-steel/80 sm:hidden">
                      {t('adminHomeDeliveryFee')}
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={MAX_FEE}
                        step={1}
                        value={current.home}
                        onChange={(event) =>
                          setFee(rate.wilaya_code, 'home', event.target.value)
                        }
                        placeholder={t('adminNotSet')}
                        aria-label={t('adminHomeFeeLabel', { name: rate.wilaya_name })}
                        className={cn(
                          'admin-field pr-12',
                          rateErrors.home && 'border-danger/30 bg-danger-soft',
                        )}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.65rem] font-semibold text-steel/80">
                        DZD
                      </span>
                    </div>
                    {rateErrors.home && (
                      <p className="mt-1 text-[0.68rem] font-medium text-danger">
                        {rateErrors.home}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[0.65rem] font-semibold uppercase tracking-wide text-steel/80 sm:hidden">
                      {t('adminPickupPointFee')}
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={MAX_FEE}
                        step={1}
                        value={current.pickup}
                        onChange={(event) =>
                          setFee(rate.wilaya_code, 'pickup', event.target.value)
                        }
                        placeholder={t('adminNotSet')}
                        aria-label={t('adminPickupFeeLabel', { name: rate.wilaya_name })}
                        className={cn(
                          'admin-field pr-12',
                          rateErrors.pickup && 'border-danger/30 bg-danger-soft',
                        )}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.65rem] font-semibold text-steel/80">
                        DZD
                      </span>
                    </div>
                    {rateErrors.pickup && (
                      <p className="mt-1 text-[0.68rem] font-medium text-danger">
                        {rateErrors.pickup}
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-steel">
          {t('adminChangesSavedTogether')}
        </p>
        <div className="flex gap-2">
          <Button
            variant="admin-secondary"
            shape="rounded"
            size="sm"
            onClick={handleReset}
            disabled={changed.length === 0 || saving}
          >
            <RefreshIcon className="h-4 w-4" />
            {t('adminReset')}
          </Button>
          <Button
            variant="admin"
            shape="rounded"
            size="sm"
            loading={saving}
            disabled={changed.length === 0}
            onClick={() => void handleSave()}
          >
            {changed.length === 0 ? t('adminSaveChanges') : t('adminSaveChangesCount', { count: changed.length })}
          </Button>
        </div>
      </div>
    </div>
  )
}
