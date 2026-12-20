import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { EmptyState } from '../../components/ui/EmptyState'
import { OrderForm } from '../../components/store/OrderForm'
import { ShoppingBagIcon } from '../../components/ui/icons'
import { Skeleton } from '../../components/ui/Skeleton'
import { useCart } from '../../context/CartContext'
import { useStorePath, useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { supabase } from '../../lib/supabase'
import type { Product } from '../../types/domain'

async function loadCheckoutProducts(ids: string[], storeId: string | null): Promise<Product[]> {
  if (ids.length === 0 || !storeId) return []

  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('store_id', storeId)
    .in('id', ids)

  if (error) throw new Error(error.message)
  return (data || []) as Product[]
}


export function CheckoutPage() {
  const { lines, clearCart } = useCart()
  const { settings, storeId, loading: settingsLoading } = useStoreSettingsContext()
  const storePath = useStorePath()
  const { t } = useStoreLanguage()

  const ids = Array.from(new Set(lines.map((line) => line.productId))).sort()
  const idsKey = ids.join(',')

  const { data, loading, error, refresh } = useAsyncData(
    () => loadCheckoutProducts(ids, storeId),
    [idsKey, storeId],
  )

  useDocumentTitle(t('checkout'))

  const productById = new Map<string, Product>()
  for (const product of data || []) productById.set(product.id, product)

  const itemViews = lines.flatMap((line) => {
    const product = productById.get(line.productId)
    if (!product) return [] as Array<{ product: Product; quantity: number; tierQuantity: number | null }>
    return [{ product, quantity: line.quantity, tierQuantity: (line.tierQuantity ?? null) as number | null }]
  })

  const unavailableItems = lines.filter((line) => !productById.get(line.productId))

  const closed = settings ? !settings.is_open : false

  if (lines.length === 0) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <EmptyState
          icon={<ShoppingBagIcon className="h-6 w-6" />}
          title={t('yourCartEmpty')}
          description={t('addBeforeCheckout')}
          action={<Link to={storePath('/')} className="inline-flex items-center justify-center h-12 rounded-full bg-brand-surface px-6 text-sm font-semibold text-brand-contrast shadow-sm transition-colors hover:bg-brand-surface-hover">{t('browseProducts')}</Link>}
        />
      </div>
    )
  }

  if ((loading && !data) || (settingsLoading && !settings)) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-64" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_23rem]">
          <div className="space-y-5">
            <Skeleton className="h-72 rounded-2xl" />
            <Skeleton className="h-56 rounded-2xl" />
          </div>
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      </div>
    )
  }

  if (error || !data || !settings) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Alert tone="error" title={t('orderFormCouldNotPrepare')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error || t('storeSettingsCouldNotLoad')}</span>
            <button type="button" className="h-10 rounded-full border border-brand bg-paper px-4 text-sm font-semibold text-brand transition-colors hover:bg-ice" onClick={refresh}>
              {t('tryAgain')}
            </button>
          </div>
        </Alert>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="border-b border-edge pb-6">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-accent">
          {t('almostThere')}
        </p>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-navy">
          {t('checkout')}
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-steel">
          {t('enterDeliveryDetails')}
        </p>
      </div>

      {closed && (
        <Alert tone="warning" className="mt-6" title={t('storeTemporarilyClosed')}>
          {t('orderingDisabled')} {settings.closed_message}
        </Alert>
      )}

      {(unavailableItems.length > 0) && (
        <Alert tone="warning" className="mt-6" title={t('cartNeedsAttention')}>
          {t('someProductsUnavailable')}{' '}
          <Link to={storePath('/cart')} className="font-semibold underline underline-offset-2">
            {t('reviewYourCart')}
          </Link>{' '}
          {t('reviewCartBeforeContinuing')}
        </Alert>
      )}

      <OrderForm
        items={itemViews}
        idPrefix="checkout"
        submitLabel={t('placeOrder')}
        blockedMessage={
          unavailableItems.length > 0
            ? t('someProductsUnavailable')
            : undefined
        }
        onSuccess={clearCart}
      />
    </div>
  )
}