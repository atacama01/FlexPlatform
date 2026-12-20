import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { Input, Select, Textarea } from '../ui/Fields'
import { ImageIcon, LockIcon, TruckIcon } from '../ui/icons'
import { ProductThumbnail } from '../ui/ProductThumbnail'
import { Skeleton } from '../ui/Skeleton'
import { useStorePath, useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import {
  CheckoutApiError,
  createOrder,
  type CreateOrderPayload,
} from '../../lib/api'
import {
  getDeliveryOptions,
  getPaymentOptions,
  getShippingFee,
} from '../../lib/delivery'
import { Money, LtrText } from '../ui/LtrText'
import { cartLineUnitTotal, getPriceTier, isMissingTierSelection } from '../../lib/priceTiers'
import { fetchCheckoutFlags } from '../../lib/settings'
import { supabase } from '../../lib/supabase'
import { cn } from '../../lib/utils'
import {
  emptyCheckoutForm,
  validateCheckoutForm,
  type CheckoutFieldErrors,
  type CheckoutFormValues,
} from '../../lib/validation'
import type {
  CheckoutFlags,
  DeliveryMethod,
  PaymentMethod,
  Product,
  ShippingRate,
} from '../../types/domain'

export interface OrderItem {
  product: Product
  quantity: number
  tierQuantity?: number | null
}

interface OrderFormData {
  rates: ShippingRate[]
  flags: CheckoutFlags
}

async function loadOrderFormData(storeId: string | null): Promise<OrderFormData> {
  const [ratesResult, flags] = await Promise.all([
    supabase
      .from('shipping_rates')
      .select('*')
      .eq('store_id', storeId ?? '')
      .order('wilaya_code', { ascending: true }),
    storeId ? fetchCheckoutFlags(storeId) : Promise.resolve({} as CheckoutFlags),
  ])

  if (ratesResult.error) throw new Error(ratesResult.error.message)

  return {
    rates: (ratesResult.data || []) as ShippingRate[],
    flags,
  }
}

const fieldIdMap: Partial<Record<keyof CheckoutFormValues, string>> = {
  fullName: 'checkout-name',
  phone: 'checkout-phone',
  wilayaCode: 'checkout-wilaya',
  commune: 'checkout-commune',
  address: 'checkout-address',
  email: 'checkout-email',
  notes: 'checkout-notes',
}

export function OrderForm({
  items,
  idPrefix = 'checkout',
  submitLabel,
  onSuccess,
  blockedMessage,
}: {
  items: OrderItem[]
  idPrefix?: string
  submitLabel?: string
  onSuccess?: () => void
  blockedMessage?: string
}) {
  const { settings, storeId, storeSlug, loading: settingsLoading } = useStoreSettingsContext()
  const storePath = useStorePath()
  const { t, wilayaName } = useStoreLanguage()
  const navigate = useNavigate()
  const [form, setForm] = useState<CheckoutFormValues>(emptyCheckoutForm)
  const [errors, setErrors] = useState<CheckoutFieldErrors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [website, setWebsite] = useState('')

  const { data, loading, error, refresh } = useAsyncData(
    () => loadOrderFormData(storeId),
    [storeId],
  )

  const ids = useMemo(
    () => Array.from(new Set(items.map((item) => item.product.id))).sort(),
    [items],
  )

  const invalidTierItems = items.filter((item) => isMissingTierSelection(item.product, item.tierQuantity))
  const overStockItems = items.filter(
    (item) =>
      item.quantity > item.product.stock_quantity ||
      item.product.stock_quantity <= 0,
  )

  const subtotal = items.reduce(
    (sum, item) => sum + cartLineUnitTotal(item.product, item.quantity, item.tierQuantity),
    0,
  )

  const selectedRate =
    data?.rates.find((rate) => String(rate.wilaya_code) === form.wilayaCode) ||
    null

  const deliveryOptions = useMemo(
    () => (settings && data ? getDeliveryOptions(settings, selectedRate) : []),
    [data, selectedRate, settings],
  )

  const paymentOptions = useMemo(
    () => (settings && data ? getPaymentOptions(settings, data.flags) : []),
    [data, settings],
  )

  const shippingFee = settings
    ? getShippingFee(settings, selectedRate, form.deliveryMethod)
    : null
  const total = shippingFee === null || !data ? null : subtotal + shippingFee
  const closed = settings ? !settings.is_open : false

  useEffect(() => {
    if (!settings || !data) return
    setForm((current) => {
      const available = getPaymentOptions(settings, data.flags)
      if (available.some((option) => option.method === current.paymentMethod)) {
        return current
      }
      return { ...current, paymentMethod: available[0]?.method || '' }
    })
  }, [data, settings])

  useEffect(() => {
    if (!deliveryOptions.length) {
      setForm((current) =>
        current.deliveryMethod === '' ? current : { ...current, deliveryMethod: '' },
      )
      return
    }
    setForm((current) => {
      if (
        current.deliveryMethod &&
        deliveryOptions.some((option) => option.method === current.deliveryMethod)
      ) {
        return current
      }
      return { ...current, deliveryMethod: deliveryOptions[0].method }
    })
  }, [deliveryOptions])

  const setField = <K extends keyof CheckoutFormValues>(
    key: K,
    value: CheckoutFormValues[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
    setSubmitError(null)
  }

  const handleWilayaChange = (value: string) => {
    const rate = data?.rates.find((entry) => String(entry.wilaya_code) === value)
    const options = settings && rate ? getDeliveryOptions(settings, rate) : []

    setForm((current) => ({
      ...current,
      wilayaCode: value,
      deliveryMethod:
        options.length > 0 &&
        !options.some((option) => option.method === current.deliveryMethod)
          ? options[0].method
          : options.some((option) => option.method === current.deliveryMethod)
            ? current.deliveryMethod
            : '',
    }))
    setErrors((current) => ({
      ...current,
      wilayaCode: undefined,
      deliveryMethod: undefined,
    }))
    setSubmitError(null)
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)

    if (closed) {
      setSubmitError(t('storeClosedOrderingDisabled'))
      return
    }

    const validation = validateCheckoutForm(form, (message) => {
      const keyByMessage: Record<string, Parameters<typeof t>[0]> = {
        'Enter your full name.': 'errorFullName',
        'Name is too long.': 'errorNameTooLong',
        'Enter a valid Algerian phone number.': 'errorPhone',
        'Choose a wilaya.': 'errorWilaya',
        'Choose a valid wilaya.': 'errorWilayaInvalid',
        'Enter your commune.': 'errorCommune',
        'Commune is too long.': 'errorCommuneTooLong',
        'Enter a detailed delivery address.': 'errorAddress',
        'Address is too long.': 'errorAddressTooLong',
        'Email is too long.': 'errorEmailTooLong',
        'Enter a valid email address or leave it empty.': 'errorEmail',
        'Notes are too long.': 'errorNotesTooLong',
        'Choose a delivery method.': 'errorWilaya',
        'Choose a payment method.': 'noPaymentCurrentlyAvailable',
      }
      const key = keyByMessage[message]
      return key ? t(key) : message
    })
    if (!validation.success) {
      setErrors(validation.errors)
      const firstField = Object.keys(validation.errors)[0] as
        | keyof CheckoutFormValues
        | undefined
      const id = firstField ? fieldIdMap[firstField] : null
      if (id) document.getElementById(`${idPrefix}-${id}`)?.focus()
      return
    }

    if (items.length === 0) {
      setSubmitError(t('nothingToOrder'))
      return
    }

    if (blockedMessage) {
      setSubmitError(blockedMessage)
      return
    }

    if (overStockItems.length > 0) {
      setSubmitError(t('requestedQuantityNoLongerAvailable'))
      return
    }

    if (!form.deliveryMethod || shippingFee === null) {
      setSubmitError(t('chooseDeliveryForWilaya'))
      return
    }

    if (!form.paymentMethod || paymentOptions.length === 0) {
      setSubmitError(t('noPaymentCurrentlyAvailable'))
      return
    }

    if (subtotal <= 0 || total === null) {
      setSubmitError(t('totalCouldNotCalculate'))
      return
    }

    setSubmitting(true)

    const signature = JSON.stringify({
      ids,
      quantities: items.map((item) => [item.product.id, item.quantity]),
      wilaya: form.wilayaCode,
      delivery: form.deliveryMethod,
    })

    const keyName = `flexstore_checkout_key_${storeId ?? 'default'}`
    const signatureName = `flexstore_checkout_signature_${storeId ?? 'default'}`
    let idempotencyKey = window.sessionStorage.getItem(keyName)
    const previousSignature = window.sessionStorage.getItem(signatureName)
    if (!idempotencyKey || previousSignature !== signature) {
      idempotencyKey = crypto.randomUUID()
      window.sessionStorage.setItem(keyName, idempotencyKey)
      window.sessionStorage.setItem(signatureName, signature)
    }

    const payload: CreateOrderPayload = {
      storeId: storeId ?? '',
      idempotencyKey,
      customer: {
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        wilayaCode: Number(form.wilayaCode),
        commune: form.commune.trim(),
        address: form.address.trim(),
        notes: form.notes.trim(),
      },
      items: items.map((item) => ({
        productId: item.product.id,
        quantity: item.quantity,
        tierQuantity: item.tierQuantity ?? null,
      })),
      deliveryMethod: form.deliveryMethod as DeliveryMethod,
      paymentMethod: form.paymentMethod as PaymentMethod,
      expectedSubtotalDzd: subtotal,
      expectedShippingFeeDzd: shippingFee,
      website: website.trim() || undefined,
    }

    try {
      const order = await createOrder(payload)
      window.sessionStorage.setItem(`flexstore_last_order_${storeSlug || 'default'}`, JSON.stringify(order))
      window.sessionStorage.removeItem(keyName)
      window.sessionStorage.removeItem(signatureName)
      onSuccess?.()
      navigate(storePath('/order-success'), { replace: true })
    } catch (submitErrorValue) {
      if (submitErrorValue instanceof CheckoutApiError) {
        const codeMessages: Record<string, Parameters<typeof t>[0]> = {
          STORE_LIMIT_REACHED: 'orderLimitReached',
          STORE_SUSPENDED: 'storeSuspended',
          PLATFORM_PAUSED: 'platformPaused',
          STORE_CLOSED: 'storeClosedOrderingDisabled',
          SHIPPING_UNAVAILABLE: 'chooseDeliveryForWilaya',
          PAYMENT_UNAVAILABLE: 'noPaymentCurrentlyAvailable',
        }
        setSubmitError(
          codeMessages[submitErrorValue.code]
            ? t(codeMessages[submitErrorValue.code])
            : submitErrorValue.message,
        )
        if (submitErrorValue.fields) {
          const mappedErrors: CheckoutFieldErrors = {}
          const serverErrorTranslation: Record<string, Parameters<typeof t>[0]> = {
            'Enter a valid full name.': 'errorFullName',
            'Enter a valid Algerian phone number.': 'errorServerPhone',
            'Enter a valid commune.': 'errorServerCommune',
            'Enter a detailed address.': 'errorServerAddress',
            'Enter a valid email address.': 'errorServerEmail',
            'Order notes are too long.': 'errorServerNotes',
          }
          const mapping: Record<string, keyof CheckoutFormValues> = {
            'customer.fullName': 'fullName',
            'customer.phone': 'phone',
            'customer.email': 'email',
            'customer.wilayaCode': 'wilayaCode',
            'customer.commune': 'commune',
            'customer.address': 'address',
            'customer.notes': 'notes',
          }
          for (const [path, message] of Object.entries(submitErrorValue.fields)) {
            const field = mapping[path]
            if (field) {
              const translatedKey = serverErrorTranslation[message]
              mappedErrors[field] = translatedKey ? t(translatedKey) : message
            }
          }
          setErrors((current) => ({ ...current, ...mappedErrors }))
        }
        if (
          ['PRICE_CHANGED', 'INSUFFICIENT_STOCK', 'PRODUCT_UNAVAILABLE'].includes(
            submitErrorValue.code,
          )
        ) {
          refresh()
        }
      } else {
        setSubmitError(t('orderCouldNotSubmit'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  if ((loading && !data) || (settingsLoading && !settings)) {
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-5">
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    )
  }

  if (error || !data || !settings) {
    return (
      <Alert tone="error" title={t('orderFormCouldNotPrepare')}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span>{error || t('storeSettingsCouldNotLoad')}</span>
          <Button variant="outline" size="sm" onClick={refresh}>
            {t('tryAgain')}
          </Button>
        </div>
      </Alert>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid items-start gap-5 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-5">
        <section className="surface p-5 sm:p-6">
          <h2 className="font-display text-xl font-semibold text-navy">
            {t('contactDetails')}
          </h2>
          <p className="text-xs text-steel">{t('useDetailsOnlyForOrder')}</p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Input
              id={`${idPrefix}-checkout-name`}
              label={t('fullName')}
              required
              autoComplete="name"
              value={form.fullName}
              onChange={(event) => setField('fullName', event.target.value)}
              error={errors.fullName}
              placeholder={t('yourFullName')}
            />
            <Input
              id={`${idPrefix}-checkout-phone`}
              label={t('phoneNumber')}
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              value={form.phone}
              onChange={(event) => setField('phone', event.target.value)}
              error={errors.phone}
              placeholder="05 00 00 00 00"
              className="text-start"
            />
            <Input
              id={`${idPrefix}-checkout-email`}
              label={t('emailOptional')}
              type="email"
              autoComplete="email"
              dir="ltr"
              value={form.email}
              onChange={(event) => setField('email', event.target.value)}
              error={errors.email}
              placeholder="you@example.com"
              wrapperClassName="sm:col-span-2"
              className="text-start"
            />
          </div>
        </section>

        <section className="surface p-5 sm:p-6">
          <h2 className="font-display text-xl font-semibold text-navy">{t('delivery')}</h2>
          <p className="text-xs text-steel">{t('whereSendOrder')}</p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Select
              id={`${idPrefix}-checkout-wilaya`}
              label={t('wilaya')}
              required
              value={form.wilayaCode}
              onChange={(event) => handleWilayaChange(event.target.value)}
              error={errors.wilayaCode}
              hint={t('chooseWilayaFees')}
            >
              <option value="">{t('selectWilaya')}</option>
              {data.rates.map((rate) => (
                <option key={rate.wilaya_code} value={rate.wilaya_code}>
                  {String(rate.wilaya_code).padStart(2, '0')} — {wilayaName(rate.wilaya_code, rate.wilaya_name)}
                </option>
              ))}
            </Select>
            <Input
              id={`${idPrefix}-checkout-commune`}
              label={t('commune')}
              required
              autoComplete="address-level2"
              value={form.commune}
              onChange={(event) => setField('commune', event.target.value)}
              error={errors.commune}
              placeholder={t('yourCommune')}
            />
            <Textarea
              id={`${idPrefix}-checkout-address`}
              label={t('detailedAddress')}
              required
              autoComplete="street-address"
              value={form.address}
              onChange={(event) => setField('address', event.target.value)}
              error={errors.address}
              placeholder={t('addressPlaceholder')}
              wrapperClassName="sm:col-span-2"
            />
            <Textarea
              id={`${idPrefix}-checkout-notes`}
              label={t('orderNotes')}
              value={form.notes}
              onChange={(event) => setField('notes', event.target.value)}
              error={errors.notes}
              placeholder={t('notesPlaceholder')}
              wrapperClassName="sm:col-span-2"
            />
          </div>

          <div className="mt-5">
            <p className="mb-2 text-[0.8rem] font-semibold text-navy">
              {t('deliveryMethod')} <span className="text-accent">*</span>
            </p>
            {form.wilayaCode === '' ? (
              <p className="rounded-xl border border-dashed border-edge bg-ice/40 px-4 py-5 text-sm text-steel">
                {t('selectWilayaMethods')}
              </p>
            ) : deliveryOptions.length === 0 ? (
              <Alert tone="error" title={t('deliveryUnavailable')}>
                {t('deliveryUnavailableDescription')}
              </Alert>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {deliveryOptions.map((option) => (
                  <label
                    key={option.method}
                    className={cn(
                      'flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors',
                      form.deliveryMethod === option.method
                        ? 'border-brand bg-brand/[0.05]'
                        : 'border-edge bg-paper hover:border-brand/30',
                    )}
                  >
                    <input
                      type="radio"
                      name={`${idPrefix}-delivery-method`}
                      value={option.method}
                      checked={form.deliveryMethod === option.method}
                      onChange={() => setField('deliveryMethod', option.method)}
                      className="mt-1 h-4 w-4 accent-brand"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-navy">
                          {t(option.method === 'HOME' ? 'homeDelivery' : 'pickupPoint')}
                        </span>
                        <span className="text-sm font-semibold text-brand">
                          <Money value={option.fee} />
                        </span>
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-steel">
                        {t(option.method === 'HOME' ? 'homeDeliveryHint' : 'pickupPointHint')}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            {form.deliveryMethod === 'PICKUP' && settings.pickup_point_info && (
              <Alert tone="info" className="mt-3" title={t('pickupInstructions')}>
                <span className="whitespace-pre-line">{settings.pickup_point_info}</span>
              </Alert>
            )}
            {errors.deliveryMethod && (
              <p className="mt-2 text-xs font-medium text-danger">{errors.deliveryMethod}</p>
            )}
          </div>
        </section>

        <section className="surface p-5 sm:p-6">
          <h2 className="font-display text-xl font-semibold text-navy">{t('payment')}</h2>
          <p className="text-xs text-steel">{t('noOnlinePayment')}</p>

          <div className="mt-5">
            {paymentOptions.length === 0 ? (
              <Alert tone="error" title={t('noPaymentAvailable')}>
                {t('orderingUnavailable')}
              </Alert>
            ) : (
              <div className="space-y-3">
                {paymentOptions.map((option) => (
                  <label
                    key={option.method}
                    className={cn(
                      'flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors',
                      form.paymentMethod === option.method
                        ? 'border-brand bg-brand/[0.05]'
                        : 'border-edge bg-paper hover:border-brand/30',
                    )}
                  >
                    <input
                      type="radio"
                      name={`${idPrefix}-payment-method`}
                      value={option.method}
                      checked={form.paymentMethod === option.method}
                      onChange={() => setField('paymentMethod', option.method)}
                      className="mt-1 h-4 w-4 accent-brand"
                    />
                    <span>
                      <span className="block text-sm font-semibold text-navy">
                        {t(option.method === 'COD' ? 'cashOnDelivery' : 'bankTransfer')}
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-steel">
                        {t(option.method === 'COD' ? 'cashOnDeliveryHint' : 'bankTransferHint')}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            {errors.paymentMethod && (
              <p className="mt-2 text-xs font-medium text-danger">{errors.paymentMethod}</p>
            )}
          </div>
        </section>

        <div className="absolute left-[-9999px] top-auto h-px w-px overflow-hidden">
          <label htmlFor={`${idPrefix}-checkout-website`}>Website</label>
          <input
            id={`${idPrefix}-checkout-website`}
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </div>
      </div>

      <aside className="lg:sticky lg:top-24">
        <div className="surface overflow-hidden">
          <div className="border-b border-edge p-5 sm:p-6">
            <h2 className="font-display text-xl font-semibold text-navy">{t('yourOrder')}</h2>
            <ul className="mt-4 space-y-3">
              {items.map((item) => {
                const tier = getPriceTier(item.product, item.tierQuantity)
                const lineTotal = cartLineUnitTotal(item.product, item.quantity, item.tierQuantity)
                const lineKey = `${item.product.id}:${item.tierQuantity ?? 'base'}`
                return (
                <li key={lineKey} className="flex items-center gap-3">
                  <div className="h-12 w-11 shrink-0 overflow-hidden rounded-lg border border-edge bg-frost/60">
                    {item.product.image_url ? (
                      <ProductThumbnail src={item.product.image_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full items-center justify-center text-brand/40">
                        <ImageIcon className="h-4 w-4" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-navy">{item.product.name}</p>
                    {tier ? (
                      <p className="text-xs text-brand">
                        {t('offerLabel')}: <LtrText>{tier.quantity}</LtrText> {t('forPrice')} <Money value={tier.total_dzd} />
                      </p>
                    ) : (
                      <p className="text-xs text-steel">
                        {t('qty')} <LtrText>{item.quantity}</LtrText> × <Money value={item.product.price_dzd} />
                      </p>
                    )}
                  </div>
                  <p className="shrink-0 text-xs font-semibold text-navy">
                    <Money value={lineTotal} />
                  </p>
                </li>
                )
              })}
            </ul>
          </div>

          <div className="p-5 sm:p-6">
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-steel">{t('subtotal')}</dt>
                <dd className="font-medium text-navy"><Money value={subtotal} /></dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-steel">{t('delivery')}</dt>
                <dd className="font-medium text-navy">
                  {shippingFee === null ? (
                    <span className="text-xs font-normal text-steel">{t('chooseDelivery')}</span>
                  ) : <Money value={shippingFee} />}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-edge pt-3">
                <dt className="font-semibold text-navy">{t('total')}</dt>
                <dd className="font-display text-2xl font-semibold text-navy">
                  {total === null ? '—' : <Money value={total} />}
                </dd>
              </div>
            </dl>

            {(overStockItems.length > 0 || invalidTierItems.length > 0) && (
              <Alert tone="warning" className="mt-4 text-xs">
                {invalidTierItems.length > 0 ? t('offerUnavailable') : t('requestedQuantityUnavailable')}
              </Alert>
            )}
            {submitError && <Alert tone="error" className="mt-4 text-xs">{submitError}</Alert>}

            <Button
              type="submit"
              fullWidth
              size="lg"
              loading={submitting}
              disabled={
                closed ||
                Boolean(blockedMessage) ||
                paymentOptions.length === 0 ||
                deliveryOptions.length === 0 ||
                overStockItems.length > 0 ||
                invalidTierItems.length > 0
              }
              className="mt-5"
            >
              <LockIcon className="h-4 w-4" />
              {submitting ? t('placingOrder') : submitLabel || t('placeOrder')}
            </Button>
            <p className="mt-3 flex items-start gap-1.5 text-[0.68rem] leading-4 text-steel">
              <TruckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {t('orderSubmittedNote')}
            </p>
          </div>
        </div>
      </aside>
    </form>
  )
}
