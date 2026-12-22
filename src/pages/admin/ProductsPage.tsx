import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { ProductThumbnail } from '../../components/ui/ProductThumbnail'
import { Skeleton } from '../../components/ui/Skeleton'
import {
  ImageIcon,
  PackageIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
  XIcon,
} from '../../components/ui/icons'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useToast } from '../../context/ToastContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { databaseErrorMessage } from '../../lib/errors'
import { formatDzd } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { deleteUnreferencedImages } from '../../lib/storage'
import { cn, foldText } from '../../lib/utils'
import type { Category, Product } from '../../types/domain'
import { useStoreLanguage } from '../../context/StoreLanguageContext'

interface ProductsData {
  products: Product[]
  categories: Category[]
}

async function loadProducts(storeId: string | null): Promise<ProductsData> {
  const [productsResult, categoriesResult] = await Promise.all([
    supabase.from('products').select('*').eq('store_id', storeId ?? '').order('created_at', { ascending: false }),
    supabase.from('categories').select('*').eq('store_id', storeId ?? '').order('name', { ascending: true }),
  ])

  if (productsResult.error) throw new Error(productsResult.error.message)
  if (categoriesResult.error) throw new Error(categoriesResult.error.message)

  return {
    products: (productsResult.data || []) as Product[],
    categories: (categoriesResult.data || []) as Category[],
  }
}

type Visibility = 'all' | 'active' | 'hidden'

export function ProductsPage() {
  const { t } = useStoreLanguage()
  useDocumentTitle(t('adminProducts'))
  const { showToast } = useToast()
  const { storeId, store } = useStoreSettingsContext()
  const { data, loading, error, refresh, setData } = useAsyncData(
    () => loadProducts(storeId),
    [storeId],
  )
  const [search, setSearch] = useState('')
  const [visibility, setVisibility] = useState<Visibility>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null)
  const [deleting, setDeleting] = useState(false)
  const debouncedSearch = useDebouncedValue(search, 180)

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const category of data?.categories || []) map.set(category.id, category.name)
    return map
  }, [data?.categories])

  const filtered = useMemo(() => {
    const term = foldText(debouncedSearch)
    return (data?.products || []).filter((product) => {
      if (visibility === 'active' && !product.is_active) return false
      if (visibility === 'hidden' && product.is_active) return false
      if (!term) return true
      const categoryName = product.category_id
        ? categoryNameById.get(product.category_id) || ''
        : ''
      return foldText(`${product.name} ${product.description} ${categoryName}`).includes(term)
    })
  }, [categoryNameById, data?.products, debouncedSearch, visibility])

  const activeCount = (data?.products || []).filter((product) => product.is_active).length

  const toggleActive = async (product: Product) => {
    setBusyId(product.id)
    const { error: updateError } = await supabase
      .from('products')
      .update({ is_active: !product.is_active })
      .eq('id', product.id)
    setBusyId(null)

    if (updateError) {
      showToast(databaseErrorMessage(updateError.message), 'error')
      return
    }

    setData((current) =>
      current
        ? {
            ...current,
            products: current.products.map((entry) =>
              entry.id === product.id
                ? { ...entry, is_active: !product.is_active }
                : entry,
            ),
          }
        : current,
    )
    showToast(
      t(product.is_active ? 'adminNowHidden' : 'adminNowVisible', { name: product.name }),
      'info',
    )
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    const images = [
      ...(deleteTarget.image_urls || []),
      deleteTarget.image_url,
      deleteTarget.landing_image_url,
    ].filter((url): url is string => typeof url === 'string' && url.trim() !== '')

    setDeleting(true)
    const { error: deleteError } = await supabase
      .from('products')
      .delete()
      .eq('id', deleteTarget.id)
    setDeleting(false)

    if (deleteError) {
      showToast(databaseErrorMessage(deleteError.message), 'error')
      return
    }

    if (storeId) {
      void deleteUnreferencedImages(storeId, images).catch((cleanupError: unknown) => {
        console.warn('Could not remove the deleted product images.', cleanupError)
      })
    }

    const name = deleteTarget.name
    setDeleteTarget(null)
    setData((current) =>
      current
        ? {
            ...current,
            products: current.products.filter((entry) => entry.id !== deleteTarget.id),
          }
        : current,
    )
    showToast(t('adminProductDeletedToast', { name }))
  }

  return (
    <div>
      <PageHeader
        eyebrow={t('adminCatalogue')}
        title={t('adminProducts')}
        description={t('adminProductsDesc')}
        actions={
          <>
            <Button variant="admin-secondary" shape="rounded" size="sm" onClick={refresh} loading={loading}>
              <RefreshIcon className="h-4 w-4" />
              {t('adminRefresh')}
            </Button>
            {store && activeCount >= store.max_products ? (
              <Button variant="admin" shape="rounded" size="sm" disabled>
                <PlusIcon className="h-4 w-4" />
                {t('adminProductLimitReached')}
              </Button>
            ) : (
              <Link
                to="/admin/products/new"
                className={buttonStyles({ variant: 'admin', shape: 'rounded', size: 'sm' })}
              >
                <PlusIcon className="h-4 w-4" />
                {t('adminAddProduct')}
              </Link>
            )}
          </>
        }
      />

      {store && activeCount >= store.max_products && (
        <Alert tone="warning" className="mt-5" title={t('adminProductLimitReached')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{t('adminProductLimitHint', { count: store.max_products })}</span>
            <Link to="/admin/plan" className="inline-flex shrink-0 items-center rounded-lg border border-warning/40 bg-paper px-3 py-1.5 text-xs font-semibold text-warning hover:bg-warning-soft">{t('adminViewPlans')}</Link>
          </div>
        </Alert>
      )}

      {error && (
        <Alert tone="error" className="mt-5" title={t('adminProductsLoadError')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              {t('adminTryAgain')}
            </Button>
          </div>
        </Alert>
      )}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-steel/80" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('adminSearchProductsLabel')}
            aria-label={t('adminSearchProductsLabel')}
            className="admin-field h-10 pl-10 pr-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-steel/80 hover:bg-frost/60 hover:text-navy"
              aria-label={t('adminClearProductSearch')}
            >
              <XIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['all', t('adminAllCount', { count: data ? data.products.length : 0 })],
              ['active', t('adminVisibleCount', { count: activeCount })],
              ['hidden', t('adminHiddenCount', { count: data ? data.products.length - activeCount : 0 })],
            ] as Array<[Visibility, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setVisibility(value)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                visibility === value
                  ? 'border-brand-surface bg-brand-surface text-brand-contrast'
                  : 'border-edge bg-paper text-steel hover:border-brand/40',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-4 text-xs text-steel">
        {loading
          ? t('adminLoadingProducts')
          : t(filtered.length === 1 ? 'adminProductsShownOne' : 'adminProductsShown', { count: filtered.length })}
      </p>

      <div className="mt-3 overflow-hidden admin-panel rounded-xl border border-edge bg-paper shadow-sm">
        <div className="hidden grid-cols-[3.2rem_1.7fr_0.8fr_0.6fr_0.8fr_auto] gap-4 border-b border-edge bg-frost/30 px-4 py-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-steel lg:grid">
          <span>{t('adminImage')}</span>
          <span>{t('adminProduct')}</span>
          <span>{t('adminPrice')}</span>
          <span>{t('adminStock')}</span>
          <span>{t('adminVisibility')}</span>
          <span className="text-right">{t('adminActions')}</span>
        </div>

        {loading && !data ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-16 rounded-lg bg-frost/60" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<PackageIcon className="h-5 w-5" />}
            title={data?.products.length ? t('adminNoMatchingProducts') : t('adminNoProductsYet')}
            description={
              data?.products.length
                ? t('adminNoMatchingProductsHint')
                : t('adminNoProductsYetHint')
            }
            action={
              data?.products.length ? (
                <Button
                  variant="admin-secondary"
                  size="sm"
                  shape="rounded"
                  onClick={() => {
                    setSearch('')
                    setVisibility('all')
                  }}
                >
                  {t('adminClearFilters')}
                </Button>
              ) : (
                <Link
                  to="/admin/products/new"
                  className={buttonStyles({ variant: 'admin', shape: 'rounded', size: 'sm' })}
                >
                  <PlusIcon className="h-4 w-4" />
                  {t('adminAddProduct')}
                </Link>
              )
            }
            className="border-edge bg-frost/30 py-12"
          />
        ) : (
          <ul className="divide-y divide-edge/60">
            {filtered.map((product) => (
              <li
                key={product.id}
                className="grid gap-3 px-4 py-3.5 lg:grid-cols-[3.2rem_1.7fr_0.8fr_0.6fr_0.8fr_auto] lg:items-center lg:gap-4"
              >
                <Link
                  to={`/admin/products/${product.id}`}
                  className="hidden h-12 w-12 overflow-hidden rounded-lg border border-edge bg-frost/30 lg:block"
                >
                  {product.image_url ? (
                    <ProductThumbnail src={product.image_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full items-center justify-center text-steel/60">
                      <ImageIcon className="h-5 w-5" />
                    </span>
                  )}
                </Link>

                <div className="min-w-0">
                  <div className="flex items-start gap-3">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-edge bg-frost/30 lg:hidden">
                      {product.image_url ? (
                        <ProductThumbnail src={product.image_url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full items-center justify-center text-steel/60">
                          <ImageIcon className="h-5 w-5" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <Link
                        to={`/admin/products/${product.id}`}
                        className="block truncate text-sm font-semibold text-navy hover:text-brand"
                      >
                        {product.name}
                      </Link>
                      <p className="mt-0.5 truncate text-xs text-steel">
                        {product.category_id
                          ? categoryNameById.get(product.category_id) || t('adminUncategorised')
                          : t('adminUncategorised')}
                        {product.description ? ` · ${product.description}` : ''}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 lg:hidden">
                        <span className="text-xs font-semibold text-navy">
                          {formatDzd(product.price_dzd)}
                        </span>
                        <span className="text-xs text-steel">
                          {t('adminStockCount', { count: product.stock_quantity })}
                        </span>
                        <Badge tone={product.is_active ? 'success' : 'neutral'}>
                          {product.is_active ? t('adminVisible') : t('adminHidden')}
                        </Badge>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="hidden text-sm font-semibold text-navy lg:block">
                  {formatDzd(product.price_dzd)}
                </p>
                <p
                  className={cn(
                    'hidden text-sm lg:block',
                    product.stock_quantity === 0
                      ? 'font-semibold text-danger'
                      : product.stock_quantity <= 5
                        ? 'font-semibold text-warning'
                        : 'text-steel',
                  )}
                >
                  {product.stock_quantity}
                </p>
                <div className="hidden lg:block">
                  <Badge tone={product.is_active ? 'success' : 'neutral'}>
                    {product.is_active ? t('adminVisible') : t('adminHidden')}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Link
                    to={`/admin/products/${product.id}`}
                    className={buttonStyles({
                      variant: 'admin-secondary',
                      shape: 'rounded',
                      size: 'sm',
                    })}
                  >
                    {t('adminEdit')}
                  </Link>
                  <button
                    type="button"
                    onClick={() => void toggleActive(product)}
                    disabled={busyId === product.id}
                    className="rounded-lg border border-edge bg-paper px-2.5 py-1.5 text-xs font-semibold text-steel transition-colors hover:bg-frost/40 disabled:opacity-50"
                  >
                    {busyId === product.id
                      ? t('adminSaving')
                      : product.is_active
                        ? t('adminHide')
                        : t('adminShow')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(product)}
                    className="rounded-lg border border-danger/30 bg-paper p-2 text-danger transition-colors hover:bg-danger-soft"
                    aria-label={t('adminDeleteNamed', { name: product.name })}
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title={t('adminDeleteProductTitle', { name: deleteTarget?.name || 'product' })}
        description={t('adminDeleteProductHint')}
        confirmLabel={t('adminDeleteProduct')}
        cancelLabel={t('adminKeepProduct')}
        tone="danger"
        loading={deleting}
      />
    </div>
  )
}
