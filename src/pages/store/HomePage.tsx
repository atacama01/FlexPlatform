import { useMemo, useState } from 'react'
import { ProductCard } from '../../components/store/ProductCard'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import {
  PackageIcon,
  SearchIcon,
  SparkleIcon,
  XIcon,
} from '../../components/ui/icons'
import { ProductGridSkeleton } from '../../components/ui/Skeleton'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { supabase } from '../../lib/supabase'
import { cn, foldText } from '../../lib/utils'
import type { Category, CheckoutFlags, Product } from '../../types/domain'

interface CatalogueData {
  products: Product[]
  categories: Category[]
  flags: CheckoutFlags | null
}

async function loadCatalogue(storeId: string): Promise<CatalogueData> {
  const [productsResult, categoriesResult, flagsResult] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .eq('store_id', storeId)
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    supabase.from('categories').select('*').eq('store_id', storeId).order('name', { ascending: true }),
    supabase.rpc('get_checkout_flags', { p_store_id: storeId }),
  ])

  if (productsResult.error) throw new Error(productsResult.error.message)
  if (categoriesResult.error) throw new Error(categoriesResult.error.message)

  return {
    products: (productsResult.data || []) as Product[],
    categories: (categoriesResult.data || []) as Category[],
    // A banner is not worth failing the catalogue over.
    flags: flagsResult.error ? null : (flagsResult.data as CheckoutFlags),
  }
}

export function HomePage() {
  const { settings, storeId, loading: settingsLoading } = useStoreSettingsContext()
  const { t } = useStoreLanguage()
  const { data, loading, error, refresh } = useAsyncData(
    () => (storeId ? loadCatalogue(storeId) : Promise.resolve({ products: [], categories: [], flags: null })),
    [storeId],
  )
  const [search, setSearch] = useState('')
  const [activeCategory, setActiveCategory] = useState('all')
  const debouncedSearch = useDebouncedValue(search, 180)

  const storeName = settings?.store_name || t('store')
  useDocumentTitle(storeName, storeName)

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const category of data?.categories || []) {
      map.set(category.id, category.name)
    }
    return map
  }, [data?.categories])

  const availableCategories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const product of data?.products || []) {
      if (product.category_id) {
        counts.set(product.category_id, (counts.get(product.category_id) || 0) + 1)
      }
    }
    return (data?.categories || []).filter((category) =>
      counts.has(category.id),
    )
  }, [data?.categories, data?.products])

  const filteredProducts = useMemo(() => {
    const term = foldText(debouncedSearch)
    return (data?.products || []).filter((product) => {
      if (activeCategory !== 'all' && product.category_id !== activeCategory) {
        return false
      }
      if (!term) return true
      const categoryName = product.category_id
        ? categoryNameById.get(product.category_id) || ''
        : ''
      return foldText(
        `${product.name} ${product.description} ${categoryName}`,
      ).includes(term)
    })
  }, [activeCategory, categoryNameById, data?.products, debouncedSearch])

  return (
    <div>
      <section className="border-b border-edge/70">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-14 lg:grid-cols-[1.35fr_0.85fr] lg:items-center lg:gap-16 lg:px-8 lg:pb-20 lg:pt-20">
          <div>
            <div className="mb-5 flex items-center gap-2.5 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-brand">
              <span className="h-px w-8 bg-brand/40" />
              {t('heroTag')}
            </div>
            <h1 className="max-w-2xl font-display text-[2.65rem] font-semibold leading-[1.02] tracking-[-0.03em] text-navy sm:text-6xl lg:text-[4.4rem]">
              {settingsLoading ? (
                <span className="inline-block h-16 w-72 animate-pulse rounded-xl bg-frost" />
              ) : (
                storeName
              )}
            </h1>
            <p className="mt-5 max-w-xl text-[0.98rem] leading-7 text-steel sm:text-lg sm:leading-8">
              {settings?.store_description ||
                t('defaultStoreDescription')}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a
                href="#collection"
                className="inline-flex h-12 items-center justify-center rounded-full bg-brand-surface px-6 text-sm font-semibold text-brand-contrast shadow-sm transition-colors hover:bg-brand-surface-hover"
              >
                {t('shopCollection')}
              </a>
              <span className="text-xs font-medium text-steel">
                {t('noAccountNeeded')}
              </span>
            </div>
            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 text-[0.75rem] font-medium text-steel">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {t('deliveryOptionsCheckout')}
              </span>
              {data?.flags?.manual_payment_available && (
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-glacier" />
                  {t('manualPayment')}
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-surface" />
                {t('personalService')}
              </span>
            </div>
          </div>

          <div className="relative">
            <div className="relative overflow-hidden rounded-[1.8rem] bg-brand-surface p-6 text-brand-contrast shadow-soft sm:p-8">
              <div className="absolute -end-12 -top-12 h-40 w-40 rounded-full bg-horizon/40 blur-sm" />
              <div className="absolute -bottom-16 -start-10 h-48 w-48 rounded-full border border-brand-contrast/15" />
              <div className="relative">
                <SparkleIcon className="h-7 w-7 text-glacier" />
                <p className="mt-10 font-display text-2xl leading-tight sm:text-[1.7rem]">
                  {t('simpleOrdering')}
                  <br />
                  {t('startToFinish')}
                </p>
                <ol className="mt-7 space-y-5 text-sm">
                  {[
                    [t('browse'), t('findWhatYouNeed')],
                    [t('shareDetails'), t('tellUsWhere')],
                    [t('relax'), t('confirmPersonally')],
                  ].map(([title, text], index) => (
                    <li key={title} className="flex gap-3.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-brand-contrast/25 text-[0.7rem] font-bold text-brand-contrast/85">
                        {index + 1}
                      </span>
                      <div>
                        <p className="font-semibold text-brand-contrast">{title}</p>
                        <p className="mt-0.5 leading-5 text-brand-contrast/90">{text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
            {/* <div className="absolute -bottom-5 -left-3 hidden rounded-2xl border border-edge bg-paper px-4 py-3 shadow-card sm:block">
              <p className="text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-steel">
                Prices in
              </p>
              <p className="mt-0.5 font-display text-xl font-semibold text-navy">
                Algerian dinar
              </p>
            </div> */}
          </div>
        </div>
      </section>

      <section
        id="collection"
        className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-accent">
              {t('collection')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-navy sm:text-4xl">
              {t('availableNow')}
            </h2>
          </div>
          {!loading && data && data.products.length > 0 && (
            <p className="text-sm text-steel">
              {filteredProducts.length} / {data.products.length} {t('products')}
            </p>
          )}
        </div>

        {(data?.products.length || 0) > 0 && (
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <SearchIcon className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-steel" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('searchProducts')}
                className="h-11 w-full rounded-full border border-edge bg-paper ps-11 pe-10 text-sm text-navy outline-none transition focus:border-brand/40 focus:ring-2 focus:ring-glacier/30"
                aria-label={t('searchProducts')}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute end-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-steel hover:bg-frost"
                  aria-label={t('clearSearch')}
                >
                  <XIcon className="h-4 w-4" />
                </button>
              )}
            </div>

            {availableCategories.length > 0 && (
              <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
                <button
                  type="button"
                  onClick={() => setActiveCategory('all')}
                  className={cn(
                    'shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition-colors',
                    activeCategory === 'all'
                      ? 'border-brand bg-brand-surface text-brand-contrast'
                      : 'border-edge bg-paper text-steel hover:border-brand/30 hover:text-navy',
                  )}
                >
                  {t('all')}
                </button>
                {availableCategories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => setActiveCategory(category.id)}
                    className={cn(
                      'shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition-colors',
                      activeCategory === category.id
                        ? 'border-brand bg-brand-surface text-brand-contrast'
                        : 'border-edge bg-paper text-steel hover:border-brand/30 hover:text-navy',
                    )}
                  >
                    {category.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="mt-8">
          {loading ? (
            <ProductGridSkeleton count={8} />
          ) : error ? (
            <Alert tone="error" title={t('productsCouldNotLoad')}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>{error}</span>
                <Button variant="outline" size="sm" onClick={refresh}>
                  {t('tryAgain')}
                </Button>
              </div>
            </Alert>
          ) : (data?.products.length || 0) === 0 ? (
            <EmptyState
              icon={<PackageIcon className="h-6 w-6" />}
              title={t('shelvesStocked')}
              description={t('productsComingSoon')}
            />
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              icon={<SearchIcon className="h-6 w-6" />}
              title={t('noProductsMatch')}
              description={t('tryAnotherSearch')}
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch('')
                    setActiveCategory('all')
                  }}
                >
                  {t('clearFilters')}
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-6 sm:gap-y-12 lg:grid-cols-3 xl:grid-cols-4">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryName={
                    product.category_id
                      ? categoryNameById.get(product.category_id)
                      : null
                  }
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
