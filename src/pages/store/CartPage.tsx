import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { PriceSummary } from '../../components/store/PriceSummary'
import { QuantityStepper } from '../../components/store/QuantityStepper'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import {
  ArrowLeftIcon,
  ImageIcon,
  ShoppingBagIcon,
  TrashIcon,
} from '../../components/ui/icons'
import { ProductThumbnail } from '../../components/ui/ProductThumbnail'
import { Skeleton } from '../../components/ui/Skeleton'
import { useCart } from '../../context/CartContext'
import { useStorePath, useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { useToast } from '../../context/ToastContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { Money, LtrText } from '../../components/ui/LtrText'
import { cartLineUnitTotal, getPriceTier } from '../../lib/priceTiers'
import { supabase } from '../../lib/supabase'
import type { Product } from '../../types/domain'

export function CartPage() {
  const { lines, updateQuantity, removeItem } = useCart()
  const { settings, storeId } = useStoreSettingsContext()
  const storePath = useStorePath()
  const { t } = useStoreLanguage()
  const { showToast } = useToast()
  useDocumentTitle(t('shoppingCart'))

  const idsKey = lines
    .map((line) => line.productId)
    .sort()
    .join(',')

  const { data: products, loading, error, refresh } = useAsyncData(
    async () => {
      if (lines.length === 0 || !storeId) return [] as Product[]
      const { data, error: queryError } = await supabase
        .from('products')
        .select('*')
        .eq('store_id', storeId)
        .in('id', lines.map((line) => line.productId))
      if (queryError) throw new Error(queryError.message)
      return (data || []) as Product[]
    },
    [idsKey, lines.length, storeId],
  )

  const productById = useMemo(() => {
    const map = new Map<string, Product>()
    for (const product of products || []) map.set(product.id, product)
    return map
  }, [products])

  // Keep locally saved quantities within the currently available stock.
  useEffect(() => {
    if (!products) return
    for (const line of lines) {
      const product = productById.get(line.productId)
      if (product && product.stock_quantity > 0 && line.quantity > product.stock_quantity) {
        updateQuantity(line.productId, product.stock_quantity, product.stock_quantity)
      }
    }
  }, [lines, productById, products, updateQuantity])

  const items = useMemo(
    () =>
      lines
        .map((line) => ({
          line,
          product: productById.get(line.productId) || null,
        }))
        .filter(
          (
            entry,
          ): entry is {
            line: (typeof lines)[number]
            product: Product
          } => Boolean(entry.product) && (entry.product?.stock_quantity ?? 0) > 0,
        ),
    [lines, productById],
  )

  const unavailable = useMemo(
    () =>
      lines.filter((line) => {
        const product = productById.get(line.productId)
        return !product || product.stock_quantity <= 0
      }),
    [lines, productById],
  )

  const overStock = items.filter(
    (item) => item.line.quantity > item.product.stock_quantity,
  )
  const subtotal = items.reduce(
    (sum, item) => sum + cartLineUnitTotal(item.product, item.line.quantity, item.line.tierQuantity),
    0,
  )
  const closed = settings ? !settings.is_open : false
  const canCheckout =
    items.length > 0 && unavailable.length === 0 && overStock.length === 0 && !closed

  if (lines.length === 0) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <EmptyState
          icon={<ShoppingBagIcon className="h-6 w-6" />}
          title={t('yourCartEmpty')}
          description={t('browseCollection')}
          action={
            <Link to={storePath('/')} className={buttonStyles()}>
              {t('startShopping')}
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="flex items-end justify-between gap-4 border-b border-edge pb-6">
        <div>
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-accent">
            {t('yourSelection')}
          </p>
          <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-navy">
            {t('shoppingCart')}
          </h1>
        </div>
        <Link
          to={storePath('/')}
          className="hidden items-center gap-2 text-sm font-medium text-steel hover:text-brand sm:flex"
        >
          <ArrowLeftIcon className="h-4 w-4 rtl:-scale-x-100" />
          {t('continueShopping')}
        </Link>
      </div>

      {closed && (
        <Alert tone="warning" className="mt-6" title={t('storeTemporarilyClosed')}>
          {t('orderingDisabled')} {settings?.closed_message}
        </Alert>
      )}

      {error && (
        <Alert tone="error" className="mt-6" title={t('storeCouldNotLoad')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={refresh}>
              {t('tryAgain')}
            </Button>
          </div>
        </Alert>
      )}

      <div className="mt-7 grid items-start gap-8 lg:grid-cols-[1fr_23rem] lg:gap-12">
        <div>
          {loading ? (
            <div className="space-y-4">
              {lines.map((line) => (
                <div key={line.productId} className="flex gap-4 rounded-2xl border border-edge bg-paper p-4">
                  <Skeleton className="h-24 w-20 shrink-0 rounded-xl" />
                  <div className="flex-1 space-y-3 py-1">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-4 w-1/4" />
                    <Skeleton className="h-8 w-32 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {items.map(({ line, product }) => {
                const tier = getPriceTier(product, line.tierQuantity)
                const lineTotal = cartLineUnitTotal(product, line.quantity, line.tierQuantity)
                const key = `${line.productId}::${line.tierQuantity ?? 'base'}`
                return (
                <div
                  key={key}
                  className="flex gap-4 rounded-2xl border border-edge bg-paper p-4 sm:gap-5"
                >
                  <Link
                    to={storePath(`/product/${product.id}`)}
                    className="h-24 w-20 shrink-0 overflow-hidden rounded-xl border border-edge bg-frost/60 sm:h-28 sm:w-24"
                  >
                    {product.image_url ? (
                      <ProductThumbnail
                        src={product.image_url}
                        alt={product.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full items-center justify-center text-brand/40">
                        <ImageIcon className="h-7 w-7" />
                      </span>
                    )}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          to={storePath(`/product/${product.id}`)}
                          className="font-display text-lg font-semibold leading-tight text-navy hover:text-brand"
                        >
                          {product.name}
                        </Link>
                        {tier ? (
                          <p className="mt-1 text-sm text-brand">{t('offerLabel')}: <LtrText>{tier.quantity}</LtrText> {t('forPrice')} <Money value={tier.total_dzd} /></p>
                        ) : (
                          <p className="mt-1 text-sm text-steel">
                            <Money value={product.price_dzd} /> {t('each')}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          removeItem(product.id, line.tierQuantity ?? null)
                          showToast(`${product.name}: ${t('removedFromCart')}`, 'info')
                        }}
                        className="rounded-full p-2 text-steel transition-colors hover:bg-danger-soft hover:text-danger"
                        aria-label={t('removeFromCart', { name: product.name })}
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {tier ? (
                        <p className="inline-flex h-11 items-center rounded-full border border-edge bg-frost/40 px-4 text-sm font-semibold text-navy">
                          {t('qty')} <LtrText className="ms-1">{line.quantity}</LtrText>
                        </p>
                      ) : (
                        <QuantityStepper
                          value={line.quantity}
                          onChange={(next) =>
                            updateQuantity(product.id, next, product.stock_quantity, null)
                          }
                          max={product.stock_quantity}
                        />
                      )}
                      <p className="text-sm font-semibold text-navy">
                        <Money value={lineTotal} />
                      </p>
                    </div>
                  </div>
                </div>
                )})}

              {unavailable.length > 0 && (
                <div className="rounded-2xl border border-warning/40 bg-warning-soft px-4 py-4">
                  <p className="text-sm font-semibold text-warning">
                    {t('someItemsUnavailable')}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-warning">
                    {t('removeItemsToContinue')}
                  </p>
                  <div className="mt-3 space-y-2">
                    {unavailable.map((line) => {
                      const product = productById.get(line.productId)
                      return (
                        <div
                          key={line.productId}
                          className="flex items-center justify-between gap-3 rounded-xl border border-warning/40 bg-paper/60 px-3 py-2"
                        >
                          <span className="min-w-0 truncate text-sm text-warning">
                            {product?.name || t('unavailableProduct')}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeItem(line.productId, line.tierQuantity ?? null)}
                            className="shrink-0 text-xs font-semibold text-warning underline decoration-warning/60 underline-offset-2 hover:text-warning"
                          >
                            {t('remove')}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {overStock.length > 0 && (
                <Alert tone="warning" title={t('stockChanged')}>
                  {t('reduceQuantity')}
                </Alert>
              )}

              <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-between">
                <Link
                  to={storePath('/')}
                  className="inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-steel hover:text-brand"
                >
                  <ArrowLeftIcon className="h-4 w-4 rtl:-scale-x-100" />
                  {t('continueShopping')}
                </Link>
              </div>
            </div>
          )}
        </div>

        <div className="lg:sticky lg:top-24">
          <PriceSummary
            subtotal={subtotal}
            shipping={null}
            total={null}
            note={t('deliveryFeesBasedOnWilaya')}
            footer={
              <div className="space-y-3">
                {canCheckout ? (
                  <Link to={storePath('/checkout')} className={buttonStyles({ fullWidth: true, size: 'lg' })}>
                    {t('proceedToCheckout')}
                  </Link>
                ) : (
                  <Button fullWidth size="lg" disabled>
                    {t('proceedToCheckout')}
                  </Button>
                )}
                {unavailable.length > 0 && (
                  <p className="text-center text-xs text-steel">
                    {t('removeUnavailableToContinue')}
                  </p>
                )}
                {closed && (
                  <p className="text-center text-xs text-steel">
                    {t('checkoutDisabledClosed')}
                  </p>
                )}
              </div>
            }
          />
        </div>
      </div>
    </div>
  )
}
