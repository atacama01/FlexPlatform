import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { QuantityStepper } from '../../components/store/QuantityStepper'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { OrderForm, type OrderItem } from '../../components/store/OrderForm'
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ImageIcon,
  PackageIcon,
  ShoppingBagIcon,
} from '../../components/ui/icons'
import { Skeleton } from '../../components/ui/Skeleton'
import { useCart } from '../../context/CartContext'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { formatTierSavings, getPriceTier, normalizePriceTiers, tierPerUnit } from '../../lib/priceTiers'
import { useStorePath, useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useToast } from '../../context/ToastContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useInView } from '../../hooks/useInView'
import { Money, LtrText } from '../../components/ui/LtrText'
import { splitProductStory } from '../../lib/productLanding'
import { productImageUrls } from '../../lib/productImages'
import { supabase } from '../../lib/supabase'
import { cn } from '../../lib/utils'
import type { Category, Product } from '../../types/domain'

interface ProductPageData {
  product: Product | null
  category: Category | null
}

async function loadProduct(id: string | undefined, storeId: string | null): Promise<ProductPageData> {
  if (!id || !storeId) return { product: null, category: null }

  const { data: product, error } = await supabase
    .from('products')
    .select('*')
    .eq('id', id)
    .eq('store_id', storeId)
    .eq('is_active', true)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!product) return { product: null, category: null }

  let category: Category | null = null
  if (product.category_id) {
    const { data: categoryRow } = await supabase
      .from('categories')
      .select('*')
      .eq('id', product.category_id)
      .maybeSingle()
    category = (categoryRow as Category | null) ?? null
  }

  return { product: product as Product, category }
}

function Reveal({
  children,
  className,
  delay = 0,
  y = 28,
}: {
  children: ReactNode
  className?: string
  delay?: number
  y?: number
}) {
  const { ref, visible } = useInView<HTMLDivElement>()
  return (
    <div
      ref={ref}
      className={cn('landing-reveal', visible && 'is-visible', className)}
      style={{ transitionDelay: `${delay}ms`, ['--reveal-y' as string]: `${y}px` }}
    >
      {children}
    </div>
  )
}

export function ProductPage() {
  const { productId } = useParams<{ productId: string }>()
  const [searchParams] = useSearchParams()
  const { addItem } = useCart()
  const { showToast } = useToast()
  const { settings, storeId } = useStoreSettingsContext()
  const storePath = useStorePath()
  const { t } = useStoreLanguage()
  const [quantity, setQuantity] = useState(1)
  const [selectedTierQty, setSelectedTierQty] = useState<number | null>(null)
  const [activeImage, setActiveImage] = useState(0)
  const [dragStartX, setDragStartX] = useState<number | null>(null)
  const [dragDeltaX, setDragDeltaX] = useState(0)
  const [showOrderForm, setShowOrderForm] = useState(false)
  const [parallax, setParallax] = useState(0)
  const orderFormRef = useRef<HTMLDivElement>(null)

  const { data, loading, error, refresh } = useAsyncData(
    () => loadProduct(productId, storeId),
    [productId, storeId],
  )

  const product = data?.product ?? null
  const category = data?.category ?? null

  useDocumentTitle(product?.name)

  useEffect(() => {
    if (searchParams.get('order') === 'now') setShowOrderForm(true)
  }, [searchParams, productId])

  useEffect(() => {
    if (showOrderForm && product) {
      orderFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [product, showOrderForm])

  useEffect(() => {
    const onScroll = () => setParallax(Math.min(window.scrollY, 420))
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const images = useMemo(() => (product ? productImageUrls(product) : []), [product])
  const galleryImages = images.length > 0 ? images : product?.image_url ? [product.image_url] : []
  const heroImage = product?.landing_image_url || null
  const storyParts = useMemo(() => splitProductStory(product?.description || ''), [product?.description])

  useEffect(() => {
    setActiveImage(0)
  }, [product?.id])

  useEffect(() => {
    if (activeImage >= galleryImages.length && galleryImages.length > 0) setActiveImage(0)
  }, [activeImage, galleryImages.length])

  const imageCount = galleryImages.length
  const safeActiveImage = imageCount === 0 ? 0 : Math.min(activeImage, imageCount - 1)
  const maxQuantity = Math.max(1, Math.min(99, product?.stock_quantity ?? 1))
  const priceTiers = useMemo(() => normalizePriceTiers(product?.price_tiers), [product?.price_tiers])
  const selectedTier = getPriceTier(product ?? { price_tiers: [] }, selectedTierQty)

  const goToImage = (index: number) => {
    if (imageCount === 0) return
    const next = (index + imageCount) % imageCount
    setActiveImage(next)
  }

  const onImagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (imageCount < 2) return
    setDragStartX(e.clientX)
    setDragDeltaX(0)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onImagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartX === null) return
    setDragDeltaX(e.clientX - dragStartX)
  }
  const onImagePointerEnd = () => {
    if (dragStartX === null) return
    if (dragDeltaX > 45) goToImage(safeActiveImage - 1)
    else if (dragDeltaX < -45) goToImage(safeActiveImage + 1)
    setDragStartX(null)
    setDragDeltaX(0)
  }


  if (loading && !data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <Skeleton className="h-4 w-24 rounded bg-frost" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <Skeleton className="aspect-[4/5] rounded-[2rem] bg-frost" />
          <div className="space-y-4 py-4">
            <Skeleton className="h-4 w-24 rounded bg-frost" />
            <Skeleton className="h-12 w-4/5 rounded bg-frost" />
            <Skeleton className="h-8 w-32 rounded bg-frost" />
            <Skeleton className="h-24 w-full rounded bg-frost" />
            <Skeleton className="h-12 w-40 rounded-full bg-frost" />
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <Alert tone="error" title={t('storeCouldNotLoad')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={refresh}>{t('tryAgain')}</Button>
          </div>
        </Alert>
      </div>
    )
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState
          icon={<PackageIcon className="h-5 w-5" />}
          title={t('productNotFound')}
          description={t('productNotFoundDescription')}
          action={<Link to={storePath('/')} className={buttonStyles({ variant: 'primary' })}>{t('backToShop')}</Link>}
        />
      </div>
    )
  }

  const outOfStock = product.stock_quantity <= 0
  const lowStock = product.stock_quantity > 0 && product.stock_quantity <= 5
  const storeClosed = settings ? !settings.is_open : false
  const selectedTierOutOfStock = Boolean(selectedTier && selectedTier.quantity > product.stock_quantity)
  const canBuy = !outOfStock && !storeClosed && !selectedTierOutOfStock

  const handleAddToCart = () => {
    if (!canBuy) return
    if (selectedTier) {
      if (selectedTier.quantity > product.stock_quantity) return
      addItem(product.id, selectedTier.quantity, product.stock_quantity, selectedTier.quantity)
    } else {
      addItem(product.id, quantity, product.stock_quantity, null)
    }
    showToast(`${product.name} - ${t('addedToCart')}`, 'success')
    window.dispatchEvent(new CustomEvent('flexy:react', { detail: { pose: 'cart', at: Date.now() } }))
  }

  const handleOrderNow = () => {
    if (!canBuy) return
    if (selectedTier && selectedTier.quantity > product.stock_quantity) return
    setShowOrderForm(true)
    window.dispatchEvent(new CustomEvent('flexy:react', { detail: { pose: 'point', at: Date.now() } }))
    window.setTimeout(() => orderFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30)
  }

  const orderItems: OrderItem[] = [
    selectedTier
      ? { product, quantity: selectedTier.quantity, tierQuantity: selectedTier.quantity }
      : { product, quantity, tierQuantity: null },
  ]

  return (
    <div className="overflow-x-clip bg-ice">
      <section className="relative isolate min-h-[100svh] overflow-hidden bg-[radial-gradient(ellipse_85%_60%_at_50%_35%,rgba(77,171,247,0.20),transparent_62%),linear-gradient(180deg,#f5faff_0%,#eaf4ff_48%,#f7fbff_100%)] text-navy dark:bg-[radial-gradient(ellipse_85%_60%_at_50%_35%,rgba(77,171,247,0.16),transparent_62%),linear-gradient(180deg,#0f1b2d_0%,#13243a_48%,#0f1b2d_100%)] dark:text-paper">
        <div className="pointer-events-none absolute inset-0" />

        <div className="mx-auto flex min-h-[100svh] max-w-[92rem] flex-col px-4 pb-5 pt-4 sm:px-6 sm:pb-7 sm:pt-6 lg:px-8">
          <header className="relative z-20 grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-navy/10 pb-4 dark:border-white/10">
            <nav className="hidden items-center gap-6 text-[11px] font-semibold uppercase tracking-[0.24em] text-steel md:flex">
              <Link to={storePath('/')} className="transition hover:text-navy dark:hover:text-white">{t('newLabel')}</Link>
              <a href="#details" className="transition hover:text-navy dark:hover:text-white">{t('shop')}</a>
              <button type="button" onClick={handleOrderNow} disabled={!canBuy} className="uppercase tracking-[0.24em] transition hover:text-navy disabled:opacity-40 dark:hover:text-white">{t('sale')}</button>
            </nav>
            <Link to={storePath('/')} className="col-start-1 justify-self-start text-sm font-semibold tracking-[0.34em] text-navy dark:text-white md:col-start-2 md:justify-self-center">
              <span className="font-display text-xl tracking-[0.08em] sm:text-2xl">{settings?.store_name || 'FLEX'}</span>
            </Link>
            <div className="col-start-3 flex items-center justify-self-end gap-2 sm:gap-3 text-navy/75 dark:text-white/80">
              <Link to={`${storePath('/')}#collection`} aria-label={t('searchProducts')} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-navy/10 bg-white/60 transition hover:border-brand/30 hover:bg-white hover:text-brand dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/30 dark:hover:text-white">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4"><circle cx="11" cy="11" r="6.5"/><path d="m16.5 16.5 3.5 3.5"/></svg>
              </Link>
              <a href="#details" aria-label={t('productPhotos')} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] transition hover:border-white/30 hover:bg-white/[0.08] hover:text-white">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4"><path d="M12 20.5 3.9 13A5.2 5.2 0 0 1 11 5.8l1 1 1-1A5.2 5.2 0 0 1 20.1 13Z"/></svg>
              </a>
              <Link to={storePath('/cart')} aria-label={t('cart')} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] transition hover:border-white/30 hover:bg-white/[0.08] hover:text-white">
                <ShoppingBagIcon className="h-4 w-4" />
              </Link>
            </div>
          </header>

          <div className="relative flex min-h-0 flex-1 items-center justify-center py-8 sm:py-10">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden px-2 text-center">
              <p className="w-full max-w-[1400px] break-words font-display text-[clamp(2.8rem,16vw,14rem)] font-black uppercase leading-[0.82] tracking-[-0.06em] text-navy/[0.08] dark:text-white/[0.07]" style={{ transform: `translateY(${parallax * 0.06}px)` }}>
                {product.name || 'PREMIUM'}
              </p>
            </div>

            <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-center">
              <Reveal className="w-full" y={26}>
                <div className="relative mx-auto w-full max-w-[340px] sm:max-w-[500px] lg:max-w-[660px]">
                  {heroImage ? (
                    <div className="relative mx-auto bg-transparent" style={{ transform: `translateY(${parallax * -0.05}px)` }}>
                      <img
                        src={heroImage}
                        alt={product.name}
                        className="landing-float-tilt mx-auto block h-auto max-h-[58svh] w-full bg-transparent object-contain sm:max-h-[62svh] [image-rendering:auto]"
                        loading="eager"
                        decoding="async"
                        draggable={false}
                      />
                    </div>
                  ) : (
                    <div className="mx-auto flex aspect-[4/5] max-h-[58svh] w-full items-center justify-center px-6">
                      <p className="text-center font-display text-5xl font-black uppercase leading-[0.9] tracking-[-0.04em] text-navy/80 sm:text-7xl dark:text-white/90" style={{ transform: 'rotate(-8deg)' }}>{product.name}</p>
                    </div>
                  )}
                </div>
              </Reveal>

              <div className="pointer-events-none absolute start-0 top-6 hidden sm:block">
                <p className="text-[11px] font-semibold uppercase tracking-[0.34em] text-steel/80">{category?.name || t('collection')}</p>
              </div>
              <div className="pointer-events-none absolute end-0 top-6 hidden sm:block">
                <p className="text-[11px] font-semibold uppercase tracking-[0.34em] text-steel/80">{t('edition')}</p>
              </div>
            </div>
          </div>

          <div className="relative z-20 grid gap-6 border-t border-navy/10 pt-5 sm:pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end lg:gap-10 dark:border-white/10">
            <Reveal y={18}>
              <div className="max-w-md">
                <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-brand">{category?.name || t('featuredDrop')}</p>
                <h1 className="mt-3 font-display text-3xl font-semibold leading-[0.95] tracking-[-0.03em] text-navy sm:text-5xl dark:text-white">{product.name}</h1>
                <p className="mt-3 max-w-sm text-sm leading-6 text-steel sm:text-[0.95rem]">
                  {(storyParts[0] || product.description || t('productFallbackDescription')).slice(0, 110)}{(storyParts[0] || product.description || '').length > 110 ? '…' : ''}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-4 sm:gap-6">
                  <div className="flex items-end gap-3">
                    {typeof product.old_price_dzd === 'number' && product.old_price_dzd > product.price_dzd && !selectedTier && (
                      <p className="font-display text-xl font-semibold tracking-tight text-steel/70 sm:text-2xl">
                        <Money value={product.old_price_dzd} className="line-through decoration-danger/60 decoration-2" />
                      </p>
                    )}
                    <p className="font-display text-3xl font-semibold tracking-tight text-navy sm:text-4xl dark:text-white"><Money value={selectedTier ? selectedTier.total_dzd : product.price_dzd} /></p>
                    {selectedTier && (
                      <p className="text-sm font-medium text-steel">{t('forUnits', { count: selectedTier.quantity })}</p>
                    )}
                  </div>
                  {lowStock && !outOfStock && <span className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">{t('onlyLeft', { count: product.stock_quantity })}</span>}
                  {outOfStock && <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">{t('currentlyUnavailable')}</span>}
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleOrderNow}
                    disabled={!canBuy}
                    className="inline-flex min-h-12 items-center gap-3 rounded-full bg-brand px-8 py-3 text-sm font-bold tracking-wide text-white shadow-[0_12px_30px_-10px_rgba(30,58,95,0.55)] transition duration-300 hover:-translate-y-0.5 hover:bg-brand-dark hover:shadow-[0_18px_36px_-10px_rgba(30,58,95,0.65)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0"
                  >
                    {t('orderNow')}
                    <span aria-hidden="true" className="text-base leading-none">→</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={!canBuy}
                    className="inline-flex min-h-12 items-center gap-2 rounded-full border border-navy/15 bg-white/60 px-5 py-3 text-sm font-semibold text-steel transition duration-300 hover:border-brand/30 hover:bg-white hover:text-navy disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/15 dark:bg-white/[0.03] dark:text-steel dark:hover:text-white"
                    aria-label={t('addToCart')}
                    title={t('addToCart')}
                  >
                    <ShoppingBagIcon className="h-4 w-4" />
                    <span>{t('addToCart')}</span>
                  </button>
                </div>
              </div>
            </Reveal>

            <Reveal delay={100} y={18} className="lg:justify-self-end">
              <div className="max-w-md lg:ms-auto lg:text-start">
                <p className="max-w-sm text-sm leading-6 text-steel sm:text-[0.95rem] lg:ms-auto">
                  {storyParts[1] || t('productStoryFallback')}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-4 lg:justify-end">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => goToImage(safeActiveImage - 1)} aria-label={t('previousImage')} disabled={imageCount < 2} className="group flex h-12 w-12 items-center justify-center rounded-full border border-navy/15 bg-white/60 text-navy transition duration-300 hover:border-brand/40 hover:bg-white hover:text-brand disabled:opacity-35 dark:border-white/20 dark:bg-transparent dark:text-white dark:hover:border-brand/50">
                      <ChevronLeftIcon className="h-5 w-5 transition group-hover:-translate-x-0.5 rtl:-scale-x-100" />
                    </button>
                    <button type="button" onClick={() => goToImage(safeActiveImage + 1)} aria-label={t('nextImage')} disabled={imageCount < 2} className="group flex h-12 w-12 items-center justify-center rounded-full border border-navy/15 bg-white/60 text-navy transition duration-300 hover:border-brand/40 hover:bg-white hover:text-brand disabled:opacity-35 dark:border-white/20 dark:bg-transparent dark:text-white dark:hover:border-brand/50">
                      <ChevronRightIcon className="h-5 w-5 transition group-hover:translate-x-0.5 rtl:-scale-x-100" />
                    </button>
                  </div>
                  <div className="min-w-[4.5rem] font-display text-lg tracking-[0.08em] text-navy/90 dark:text-white/90" dir="ltr">
                    <span>{String(Math.min(safeActiveImage + 1, Math.max(imageCount, 1))).padStart(2, '0')}</span>
                    <span className="mx-2 text-navy/25 dark:text-white/25">/</span>
                    <span className="text-steel">{String(Math.max(imageCount, 1)).padStart(2, '0')}</span>
                  </div>

                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>
      {storyParts.length > 0 && (
        <section id="story" className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <Reveal className="mx-auto max-w-2xl text-center">
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.26em] text-brand">{t('theStory')}</p>
            <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-navy sm:text-5xl">{product.name}</h2>
          </Reveal>
          <div className="mx-auto mt-10 max-w-4xl space-y-4 sm:mt-14 sm:space-y-5">
            {storyParts.map((part, index) => {
              const left = index % 2 === 0
              return (
                <Reveal key={`${index}-${part.slice(0, 24)}`} delay={Math.min(index * 70, 280)} y={34}>
                  <div className={cn('flex', left ? 'justify-start' : 'justify-end')}>
                    <div className={cn(
                      'relative max-w-xl rounded-[1.5rem] border border-edge/80 bg-paper/80 px-5 py-5 shadow-[0_10px_35px_-20px_rgba(30,58,95,0.35)] backdrop-blur sm:px-6 sm:py-6',
                      left ? 'me-0 sm:me-14' : 'ms-0 sm:ms-14',
                    )}>
                      <span className={cn('absolute top-7 h-px w-8 bg-brand/40 sm:w-14', left ? '-start-3 sm:-start-10' : '-end-3 sm:-end-10')} />
                      <p className="text-[0.65rem] font-bold uppercase tracking-[0.22em] text-brand/70"><LtrText>0{index + 1}</LtrText></p>
                      <p className={cn('mt-3 text-base leading-7 text-navy/88 sm:text-xl sm:leading-9', !left && 'sm:text-end')}>{part}</p>
                    </div>
                  </div>
                </Reveal>
              )
            })}
          </div>
        </section>
      )}

      <section id="details" className="mx-auto max-w-6xl px-4 pb-10 sm:px-6 sm:pb-16">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12">
          <Reveal className="min-w-0" y={24}>
            <div className="lg:sticky lg:top-24">
              <div className="relative mx-auto max-w-[520px] px-4 pb-10 pt-2 sm:px-8">
                <div
                  className="relative aspect-[4/5] touch-pan-y select-none"
                  onPointerDown={onImagePointerDown}
                  onPointerMove={onImagePointerMove}
                  onPointerUp={onImagePointerEnd}
                  onPointerCancel={onImagePointerEnd}
                  onPointerLeave={onImagePointerEnd}
                >
                  {/* stack depth plate */}
                  {imageCount > 1 && (
                    <>
                      <div className="absolute inset-0 rounded-[1.75rem] border border-edge/50 bg-frost/70 shadow-sm" style={{ transform: 'translateY(28px) scale(0.9) rotate(-4deg)', transformOrigin: 'center bottom' }} />
                      <div className="absolute inset-0 rounded-[1.75rem] border border-edge/60 bg-paper/80 shadow-sm" style={{ transform: 'translateY(18px) scale(0.94) rotate(3deg)', transformOrigin: 'center bottom' }} />
                    </>
                  )}

                  {galleryImages.length > 0 ? (
                    galleryImages.map((imageUrl, index) => {
                      const total = galleryImages.length
                      const raw = (index - safeActiveImage + total) % total
                      // "just left" card drops below the stack
                      const offset = raw === total - 1 && total > 1 ? Math.min(total, 4) : raw
                      if (offset > 4) return null
                      const isTop = offset === 0
                      const isLeaving = raw === total - 1 && total > 1
                      const scale = isLeaving ? 0.84 : Math.max(0.86, 1 - offset * 0.055)
                      const translateY = isLeaving ? 90 : offset * 22
                      const translateX = isTop ? dragDeltaX * 0.18 : offset === 1 ? 10 : offset === 2 ? -10 : offset === 3 ? 6 : 0
                      const rotate = isTop ? dragDeltaX * 0.035 : offset === 1 ? 3.5 : offset === 2 ? -3.5 : offset === 3 ? 2 : 0
                      const opacity = isLeaving ? 0 : offset === 0 ? 1 : offset === 1 ? 0.92 : offset === 2 ? 0.78 : 0.62
                      const blur = offset > 1 ? `blur(${(offset - 1) * 0.3}px)` : 'none'
                      return (
                        <div
                          key={`${imageUrl}-${index}`}
                          className={cn(
                            'absolute inset-0 overflow-hidden rounded-[1.75rem] border bg-paper',
                            isTop && dragStartX !== null ? 'transition-none' : 'transition-[transform,opacity,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
                            isTop ? 'border-brand/25 shadow-[0_28px_70px_-24px_rgba(30,58,95,0.55)] ring-1 ring-brand/10' : 'border-edge/80 shadow-[0_16px_40px_-24px_rgba(30,58,95,0.35)]',
                          )}
                          style={{
                            zIndex: 50 - offset,
                            transform: `translate3d(${translateX}px, ${translateY}px, 0) scale(${scale}) rotate(${rotate}deg)`,
                            opacity,
                            filter: blur,
                            pointerEvents: isTop ? 'auto' : 'none',
                          }}
                        >
                          <img
                            src={imageUrl}
                            alt={product.name}
                            className={cn('h-full w-full object-cover transition-transform duration-700 ease-out', isTop ? 'scale-100' : 'scale-[1.02]')}
                            loading={index === safeActiveImage ? 'eager' : 'lazy'}
                            decoding="async"
                            draggable={false}
                          />
                          {isTop && (
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-navy/20 to-transparent" />
                          )}
                        </div>
                      )
                    })
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-[1.75rem] border border-edge/80 bg-paper text-brand/35">
                      <ImageIcon className="h-12 w-12" />
                      <span className="text-xs font-semibold uppercase tracking-[0.14em]">{t('noImage')}</span>
                    </div>
                  )}
                </div>

                {imageCount > 1 && (
                  <div className="mt-8 flex items-center justify-center gap-3 sm:mt-10">
                    <button type="button" onClick={() => goToImage(safeActiveImage - 1)} aria-label={t('previousImage')} className="group flex h-11 w-11 items-center justify-center rounded-full border border-edge/80 bg-paper/95 text-navy shadow-sm transition hover:border-brand/30 hover:bg-white hover:text-brand">
                      <ChevronLeftIcon className="h-4 w-4 transition group-hover:-translate-x-0.5 rtl:-scale-x-100" />
                    </button>
                    <div className="flex items-center gap-2">
                      {galleryImages.map((_, index) => (
                        <button key={index} type="button" aria-label={`Show image ${index + 1}`} aria-pressed={index === safeActiveImage} onClick={() => goToImage(index)} className={cn('h-2.5 rounded-full transition-all duration-300', index === safeActiveImage ? 'w-7 bg-brand shadow-[0_0_0_3px_rgba(30,58,95,0.08)]' : 'w-2.5 bg-edge hover:bg-brand/40')} />
                      ))}
                    </div>
                    <button type="button" onClick={() => goToImage(safeActiveImage + 1)} aria-label={t('nextImage')} className="group flex h-11 w-11 items-center justify-center rounded-full border border-edge/80 bg-paper/95 text-navy shadow-sm transition hover:border-brand/30 hover:bg-white hover:text-brand">
                      <ChevronRightIcon className="h-4 w-4 transition group-hover:translate-x-0.5 rtl:-scale-x-100" />
                    </button>
                    <span className="ms-1 min-w-[3rem] text-center font-display text-sm font-semibold tabular-nums text-steel" dir="ltr">
                      {String(safeActiveImage + 1).padStart(2, '0')}/{String(imageCount).padStart(2, '0')}
                    </span>
                  </div>
                )}
              </div>

              {imageCount > 1 && (
                <div className="mx-auto mt-3 grid max-w-[400px] grid-cols-6 gap-2 sm:gap-2.5">
                  {galleryImages.map((imageUrl, index) => {
                    const selected = index === safeActiveImage
                    return (
                      <button key={`${imageUrl}-${index}`} type="button" onClick={() => goToImage(index)} aria-label={`Show image ${index + 1}`} aria-pressed={selected} className={cn('aspect-square overflow-hidden rounded-xl border bg-frost/40 transition duration-300', selected ? '-translate-y-0.5 border-brand shadow-md ring-2 ring-brand/20' : 'border-edge/80 opacity-80 hover:-translate-y-0.5 hover:border-brand/35 hover:opacity-100')}>
                        <img src={imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" />
                      </button>
                    )
                  })}
                </div>
              )}
              <p className="mt-3 text-center text-xs text-steel">{imageCount > 1 ? t('swipePhotosHint') : t('realPhoto')}</p>
            </div>
          </Reveal>

          <Reveal className="min-w-0" delay={80} y={24}>
            <div className="rounded-[2rem] border border-edge/80 bg-paper/75 p-5 shadow-[0_18px_50px_-30px_rgba(30,58,95,0.35)] backdrop-blur sm:p-7 lg:p-8">
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.24em] text-brand">{category?.name || t('product')}</p>
              <h2 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-navy sm:text-4xl">{product.name}</h2>
              <div className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-1">
                {typeof product.old_price_dzd === 'number' && product.old_price_dzd > product.price_dzd && !selectedTier && (
                  <p className="font-display text-xl font-semibold tracking-tight text-steel/70 sm:text-2xl">
                    <Money value={product.old_price_dzd} className="line-through decoration-danger/60 decoration-2" />
                  </p>
                )}
                <p className="font-display text-3xl font-semibold tracking-tight text-navy"><Money value={selectedTier ? selectedTier.total_dzd : product.price_dzd} /></p>
                {selectedTier && <p className="text-sm font-medium text-steel">{t('forUnits', { count: selectedTier.quantity })}</p>}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {outOfStock ? (
                  <span className="inline-flex rounded-full border border-edge bg-frost px-3 py-1 text-xs font-semibold text-steel">{t('currentlyUnavailable')}</span>
                ) : lowStock ? (
                  <span className="inline-flex rounded-full border border-amber-300/70 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">{t('onlyLeft', { count: product.stock_quantity })}</span>
                ) : (
                  <span className="inline-flex rounded-full border border-emerald-300/70 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200">{t('inStock')}</span>
                )}
                <span className="inline-flex rounded-full border border-edge bg-ice px-3 py-1 text-xs font-semibold text-steel">{t('deliveryCalculated')}</span>
              </div>

              {product.description && (
                <div className="mt-6 border-t border-edge/70 pt-6">
                  <p className="text-[0.65rem] font-bold uppercase tracking-[0.18em] text-steel">{t('details')}</p>
                  <p className="mt-3 whitespace-pre-line text-[0.98rem] leading-7 text-steel">{product.description}</p>
                </div>
              )}

              <div className="mt-7 border-t border-edge/70 pt-6">
                {storeClosed && <Alert tone="warning" className="mb-4">{settings?.closed_message || t('temporarilyClosed')}</Alert>}
                {outOfStock && !storeClosed && <Alert tone="warning" className="mb-4">{t('currentlyUnavailable')}</Alert>}

                {canBuy || (selectedTierOutOfStock && !storeClosed && !outOfStock) ? (
                  <div className="space-y-4">
                    {priceTiers.length > 0 ? (
                      <div>
                        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-steel">{t('chooseOffer')}</p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <button
                            type="button"
                            onClick={() => setSelectedTierQty(null)}
                            className={cn('rounded-2xl border p-4 text-start transition', selectedTierQty === null ? 'border-brand bg-brand/[0.06] shadow-sm ring-1 ring-brand/20' : 'border-edge bg-white/60 hover:border-brand/30 dark:bg-white/[0.03]')}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="text-sm font-semibold text-navy dark:text-white">{t('singleUnit')}</p>
                                <p className="mt-1 text-xs text-steel">1 × <Money value={product.price_dzd} /></p>
                              </div>
                              <span className={cn('mt-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full border', selectedTierQty === null ? 'border-brand bg-brand text-white' : 'border-edge bg-paper')}>
                                {selectedTierQty === null && <span className="h-2 w-2 rounded-full bg-white" />}
                              </span>
                            </div>
                          </button>
                          {priceTiers.map((tier) => {
                            const disabled = tier.quantity > product.stock_quantity
                            const savings = formatTierSavings(product.price_dzd, tier)
                            const selected = selectedTierQty === tier.quantity
                            return (
                              <button
                                key={tier.quantity}
                                type="button"
                                disabled={disabled}
                                onClick={() => setSelectedTierQty(tier.quantity)}
                                className={cn('rounded-2xl border p-4 text-start transition disabled:cursor-not-allowed disabled:opacity-45', selected ? 'border-brand bg-brand/[0.06] shadow-sm ring-1 ring-brand/20' : 'border-edge bg-white/60 hover:border-brand/30 dark:bg-white/[0.03]')}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-semibold text-navy dark:text-white">{tier.quantity} {t('unitsFor')} <Money value={tier.total_dzd} /></p>
                                    <p className="mt-1 text-xs text-steel"><Money value={tierPerUnit(tier)} /> / {t('unit')}</p>
                                    <p className="mt-1 text-[0.68rem] font-semibold text-success">{t('savePercent', { percent: savings })}</p>
                                    {disabled && <p className="mt-1 text-[0.68rem] font-semibold text-warning">{t('notEnoughStockForOffer')}</p>}
                                  </div>
                                  <span className={cn('mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', selected ? 'border-brand bg-brand text-white' : 'border-edge bg-paper')}>
                                    {selected && <span className="h-2 w-2 rounded-full bg-white" />}
                                  </span>
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-steel">{t('quantity')}</label>
                        <QuantityStepper value={quantity} onChange={setQuantity} max={maxQuantity} />
                        {lowStock && <p className="mt-2 text-xs text-steel">{product.stock_quantity} {t('availableNow').toLowerCase()}</p>}
                      </div>
                    )}

                    {selectedTierOutOfStock && <p className="text-xs font-medium text-warning">{t('notEnoughStockForOffer')}</p>}

                    <div className="rounded-2xl bg-frost/50 px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm text-steel">{t('total')}</span>
                        <span className="font-display text-xl font-semibold text-navy dark:text-white"><Money value={selectedTier ? selectedTier.total_dzd : product.price_dzd * quantity} /></span>
                      </div>
                      {selectedTier && <p className="mt-1 text-xs text-steel">{selectedTier.quantity} {t('unitsFor')} <Money value={selectedTier.total_dzd} /></p>}
                      {!selectedTier && quantity > 1 && <p className="mt-1 text-xs text-steel">{quantity} × <Money value={product.price_dzd} /></p>}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Button fullWidth size="lg" onClick={handleOrderNow} disabled={!canBuy}>{t('orderNow')}</Button>
                      <Button fullWidth size="lg" variant="outline" onClick={handleAddToCart} disabled={!canBuy} className="border-brand/25 text-steel hover:text-navy"><ShoppingBagIcon className="h-4 w-4" />{t('addToCart')}</Button>
                    </div>

                    <p className="text-xs leading-5 text-steel">{t('smoothCheckoutHint')}</p>
                  </div>
                ) : (
                  <Link to={storePath('/')} className={cn(buttonStyles({ variant: 'secondary', size: 'lg' }), 'w-full sm:w-auto')}>{t('continueShopping')}</Link>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-steel">
                <Link to={storePath('/cart')} className="font-semibold text-brand hover:text-brand-dark">{t('viewCart')}</Link>
                <Link to={storePath('/')} className="inline-flex items-center gap-1.5 hover:text-brand"><ArrowLeftIcon className="h-3.5 w-3.5 rtl:-scale-x-100" />{t('continueShopping')}</Link>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {showOrderForm && canBuy && (
        <section ref={orderFormRef} className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-16 sm:px-6 sm:pb-24">
          <Reveal y={24}>
            <div className="mb-6 max-w-2xl">
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.26em] text-brand">{t('orderNow')}</p>
              <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-navy sm:text-4xl">{t('completeYourOrder')}</h2>
              <p className="mt-3 text-sm leading-7 text-steel">{t('completeOrderHint')}</p>
            </div>
            <OrderForm items={orderItems} idPrefix={`product-${product.id}`} submitLabel={t('placeOrder')} />
          </Reveal>
        </section>
      )}

      {canBuy && !showOrderForm && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-edge/80 bg-paper/92 p-3 backdrop-blur sm:hidden">
          <div className="mx-auto flex max-w-6xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-navy">{product.name}</p>
              <p className="text-xs text-steel"><Money value={selectedTier ? selectedTier.total_dzd : product.price_dzd * Math.max(1, quantity)} />{selectedTier ? <span> · {selectedTier.quantity} {t('unitsFor').replace('for','').trim()}</span> : null}</p>
            </div>
            <Button onClick={handleOrderNow} size="sm" className="shrink-0">{t('orderNow')}</Button>
          </div>
        </div>
      )}
      <div className={cn(canBuy && !showOrderForm ? 'h-20 sm:h-0' : '')} />
    </div>
  )
}
