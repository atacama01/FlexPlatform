import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import {
  CheckCircleIcon,
  CopyIcon,
  CreditCardIcon,
  MapPinIcon,
  ShoppingBagIcon,
  TruckIcon,
} from '../../components/ui/icons'
import { useStorePath, useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { useToast } from '../../context/ToastContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { copyText } from '../../lib/clipboard'
import { formatDateTime } from '../../lib/format'
import { Money, LtrText } from '../../components/ui/LtrText'
import type { OrderReceipt } from '../../types/domain'

const LAST_ORDER_KEY = 'flexstore_last_order'

function readLastOrder(storageKey: string): OrderReceipt | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof (parsed as OrderReceipt).orderNumber !== 'string' ||
      !Array.isArray((parsed as OrderReceipt).items)
    ) {
      return null
    }
    return parsed as OrderReceipt
  } catch {
    return null
  }
}

export function OrderSuccessPage() {
  const { storeSlug: routeSlug } = useParams<{ storeSlug?: string }>()
  const orderKey = `${LAST_ORDER_KEY}_${routeSlug || 'default'}`
  const [order] = useState<OrderReceipt | null>(() => readLastOrder(orderKey))
  const { settings } = useStoreSettingsContext()
  const storePath = useStorePath()
  const { language, t } = useStoreLanguage()
  const { showToast } = useToast()
  useDocumentTitle(order ? `${t('orderNumber')} ${order.orderNumber}` : t('orderConfirmation'))

  if (!order) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <EmptyState
          icon={<ShoppingBagIcon className="h-6 w-6" />}
          title={t('noRecentOrder')}
          description={t('orderConfirmationDescription')}
          action={
            <Link to={storePath('/')} className={buttonStyles()}>
              {t('backToShop')}
            </Link>
          }
        />
      </div>
    )
  }

  const manualPaymentLink =
    order.paymentMethod === 'MANUAL' && settings?.payment_page_enabled
      ? `/pay/${settings.payment_slug}`
      : null

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success ring-1 ring-success/40">
          <CheckCircleIcon className="h-9 w-9" />
        </div>
        <p className="mt-5 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-accent">
          {t('orderReceived')}
        </p>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-navy">
          {t('thankYou', { name: order.customerName.split(' ')[0] })}
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-steel">
          {t('orderSaved')}{' '}
          <LtrText className="font-medium text-navy">{order.customerPhone}</LtrText>{' '}
          {t('ifConfirming')}
        </p>
      </div>

      {order.paymentMethod === 'MANUAL' && (
        <Alert
          tone={manualPaymentLink ? 'info' : 'warning'}
          className="mt-8"
          title={t('manualPaymentSelected')}
        >
          <p>
            {manualPaymentLink
              ? t('completeTransfer')
              : t('storeWillSharePayment')}
          </p>
          {manualPaymentLink && (
            <Link
              to={manualPaymentLink}
              className="mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-2"
            >
              <CreditCardIcon className="h-4 w-4" />
              {t('viewPaymentDetails')}
            </Link>
          )}
        </Alert>
      )}

      <div className="surface mt-8 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-edge p-5 sm:p-6">
          <div>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-steel">
              {t('orderNumber')}
            </p>
            <p className="mt-1 font-display text-2xl font-semibold text-navy">
              <LtrText>{order.orderNumber}</LtrText>
            </p>
            <p className="mt-1 text-xs text-steel">
              {t('placed')} <LtrText>{formatDateTime(order.createdAt, language === 'ar' ? 'ar-DZ' : 'en-GB')}</LtrText>
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            shape="rounded"
            onClick={async () => {
              const copied = await copyText(order.orderNumber)
              showToast(
                copied ? t('orderNumberCopied') : t('couldNotCopyOrderNumber'),
                copied ? 'success' : 'error',
              )
            }}
          >
            <CopyIcon className="h-4 w-4" />
            {t('copy')}
          </Button>
        </div>

        <div className="grid gap-6 p-5 sm:grid-cols-2 sm:p-6">
          <div>
            <p className="flex items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-steel">
              <TruckIcon className="h-4 w-4 text-brand" />
              {t('delivery')}
            </p>
            <p className="mt-2 text-sm font-semibold text-navy">
              {t(order.deliveryMethod === 'HOME' ? 'homeDelivery' : 'pickupPoint')}
            </p>
            <p className="mt-1 text-sm leading-6 text-steel">
              {order.wilayaName}, {order.commune}
              <br />
              {order.deliveryAddress}
            </p>
            {order.pickupPointInfo && (
              <p className="mt-2 whitespace-pre-line rounded-lg bg-ice px-3 py-2 text-xs leading-5 text-navy/80">
                {order.pickupPointInfo}
              </p>
            )}
          </div>

          <div>
            <p className="flex items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-steel">
              <MapPinIcon className="h-4 w-4 text-brand" />
              {t('summary')}
            </p>
            <dl className="mt-2 space-y-1.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-steel">{t('payment')}</dt>
                <dd className="font-medium text-navy">
                  {t(order.paymentMethod === 'COD' ? 'cashOnDelivery' : 'bankTransfer')}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-steel">{t('subtotal')}</dt>
                <dd className="text-navy"><Money value={order.subtotalDzd} /></dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-steel">{t('delivery')}</dt>
                <dd className="text-navy"><Money value={order.shippingFeeDzd} /></dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-edge pt-2">
                <dt className="font-semibold text-navy">{t('total')}</dt>
                <dd className="font-semibold text-navy">
                  <Money value={order.totalDzd} />
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="border-t border-edge bg-ice/40 p-5 sm:p-6">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-steel">
            {t('itemsLabel')}
          </p>
          <ul className="mt-3 space-y-2.5">
            {order.items.map((item, index) => (
              <li
                key={`${item.productName}-${index}`}
                className="flex items-start justify-between gap-4 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium text-navy">{item.productName}</p>
                  <p className="text-xs text-steel">
                    {t('qty')} <LtrText>{item.quantity}</LtrText> × <Money value={item.unitPriceDzd} />
                  </p>
                  {item.offerQuantity && item.offerTotalDzd ? (
                    <p className="text-[0.68rem] font-semibold text-brand">{t('offerLabel')}: <LtrText>{item.offerQuantity}</LtrText> {t('forPrice')} <Money value={item.offerTotalDzd} /></p>
                  ) : null}
                </div>
                <p className="shrink-0 font-semibold text-navy">
                  <Money value={item.lineTotalDzd} />
                </p>
              </li>
            ))}
          </ul>
          {order.notes && (
            <div className="mt-4 rounded-lg border border-edge bg-paper px-3 py-2.5">
              <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-steel">
                {t('yourNote')}
              </p>
              <p className="mt-1 whitespace-pre-line text-sm text-navy/80">
                {order.notes}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Link to={storePath('/')} className={buttonStyles({ variant: 'primary' })}>
          {t('continueShopping')}
        </Link>
        {settings?.contact_phone && (
          <a
            href={`tel:${settings.contact_phone.replace(/\s/g, '')}`}
            className={buttonStyles({ variant: 'outline' })}
            dir="ltr"
          >
            {t('contact')}
          </a>
        )}
      </div>

      <p className="mt-6 text-center text-xs leading-5 text-steel">
        {t('keepOrderNumber')}
      </p>
    </div>
  )
}
