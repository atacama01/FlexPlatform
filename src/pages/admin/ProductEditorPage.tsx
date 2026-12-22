import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input, Select, Textarea } from '../../components/ui/Fields'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import {
  ArrowLeftIcon,
  CheckIcon,
  ImageIcon,
  PackageIcon,
  TrashIcon,
  UploadIcon,
} from '../../components/ui/icons'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useToast } from '../../context/ToastContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { databaseErrorMessage, errorMessage } from '../../lib/errors'
import { isHttpImageUrl, productImageUrls } from '../../lib/productImages'
import { supabase } from '../../lib/supabase'
import { formatImageSize } from '../../lib/imageCompression'
import { fetchStoreUsage } from '../../lib/limits'
import { isPngImageUrl } from '../../lib/productLanding'
import { deleteUnreferencedImages, MAX_PRODUCT_IMAGES, uploadStoreImage, uploadStoreImages, validateImageFile } from '../../lib/storage'
import { parseNonNegativeInteger } from '../../lib/validation'
import { MAX_PRICE_TIERS, normalizePriceTiers, validatePriceTiers, type PriceTier } from '../../lib/priceTiers'
import type { Category, Product } from '../../types/domain'
import { useStoreLanguage } from '../../context/StoreLanguageContext'

interface EditorData {
  product: Product | null
  categories: Category[]
}

async function loadEditorData(productId: string | undefined, storeId: string | null): Promise<EditorData> {
  const { data: categories, error: categoriesError } = await supabase
    .from('categories')
    .select('*')
    .eq('store_id', storeId ?? '')
    .order('name', { ascending: true })

  if (categoriesError) throw new Error(categoriesError.message)

  if (!productId || productId === 'new') {
    return { product: null, categories: (categories || []) as Category[] }
  }

  const { data: product, error: productError } = await supabase
    .from('products')
    .select('*')
    .eq('id', productId)
    .eq('store_id', storeId ?? '')
    .maybeSingle()

  if (productError) throw new Error(productError.message)

  return {
    product: (product as Product | null) ?? null,
    categories: (categories || []) as Category[],
  }
}

interface ProductFormState {
  name: string
  description: string
  price: string
  oldPrice: string
  stock: string
  categoryId: string
  imageUrls: string[]
  landingImageUrl: string
  isActive: boolean
  tiers: Array<{ quantity: string; total: string }>
}

const emptyForm: ProductFormState = {
  name: '',
  description: '',
  price: '',
  oldPrice: '',
  stock: '0',
  categoryId: '',
  imageUrls: [],
  landingImageUrl: '',
  isActive: true,
  tiers: [],
}

export function ProductEditorPage() {
  const { t } = useStoreLanguage()
  const integerMessages = {
    wholeNumber: (field: string) => t('adminWholeNumber', { field }),
    tooLarge: (field: string) => t('adminFieldTooLarge', { field }),
  }
  const imageMessages = {
    invalidType: t('adminImageTypeHint'),
    tooLarge: t('adminImageSizeHint'),
  }
  const tierMessages = {
    maxOffers: t('adminOfferLimit', { count: MAX_PRICE_TIERS }),
    invalidQuantity: t('adminOfferQuantityHint'),
    invalidPrice: t('adminOfferPriceHint'),
    duplicateQuantity: t('adminOfferUnique'),
    tooExpensive: (quantity: number, total: number) =>
      t('adminOfferTooExpensive', { quantity, total }),
  }
  const { productId } = useParams<{ productId: string }>()
  const isNew = !productId || productId === 'new'
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { storeId, store } = useStoreSettingsContext()
  const { data, loading, error, refresh } = useAsyncData(
    () => loadEditorData(productId, storeId),
    [productId, storeId],
  )
  const [form, setForm] = useState<ProductFormState>(emptyForm)
  const [initialized, setInitialized] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof ProductFormState, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadingLanding, setUploadingLanding] = useState(false)
  const [manualUrl, setManualUrl] = useState('')
  const [manualUrlError, setManualUrlError] = useState<string | undefined>()
  const [imageError, setImageError] = useState<string | null>(null)
  const [landingImageError, setLandingImageError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const landingFileInputRef = useRef<HTMLInputElement>(null)
  const originalImagesRef = useRef<string[]>([])

  useDocumentTitle(isNew ? t('adminNewProduct') : data?.product?.name || t('adminEditProduct'))

  useEffect(() => {
    if (!data) return
    setInitialized(false)
    originalImagesRef.current = data.product
      ? [...new Set([
          ...productImageUrls(data.product),
          ...(data.product.landing_image_url ? [data.product.landing_image_url] : []),
        ])]
      : []
    if (data.product) {
      setForm({
        name: data.product.name,
        description: data.product.description,
        price: String(data.product.price_dzd),
        oldPrice: data.product.old_price_dzd ? String(data.product.old_price_dzd) : '',
        stock: String(data.product.stock_quantity),
        categoryId: data.product.category_id || '',
        imageUrls: productImageUrls(data.product),
        landingImageUrl: data.product.landing_image_url || '',
        isActive: data.product.is_active,
        tiers: normalizePriceTiers(data.product.price_tiers).map((tier) => ({ quantity: String(tier.quantity), total: String(tier.total_dzd) })),
      })
    } else {
      setForm(emptyForm)
    }
    setManualUrl('')
    setManualUrlError(undefined)
    setImageError(null)
    setLandingImageError(null)
    setFieldErrors({})
    setFormError(null)
    setInitialized(true)
  }, [data])

  const setField = <K extends keyof ProductFormState>(
    key: K,
    value: ProductFormState[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }))
    setFieldErrors((current) => ({ ...current, [key]: undefined }))
    setFormError(null)
  }

  const setImages = (images: string[]) => {
    setForm((current) => ({ ...current, imageUrls: images }))
    setFieldErrors((current) => ({ ...current, imageUrls: undefined }))
    setImageError(null)
  }

  const handleFiles = async (files: File[]) => {
    if (files.length === 0) return
    const selected = files
    const available = MAX_PRODUCT_IMAGES - form.imageUrls.length
    if (available <= 0) {
      setImageError(t('adminImageLimit', { count: MAX_PRODUCT_IMAGES }))
      return
    }

    const filesToUpload = selected.slice(0, available)
    const skipped = selected.length - filesToUpload.length
    if (store && storeId) {
      try {
        const usage = await fetchStoreUsage(storeId)
        const allowed = store.max_images - usage.images
        if (allowed <= 0) {
          setImageError(t('adminImagePlanLimit', { count: store.max_images }))
          return
        }
        filesToUpload.splice(Math.max(0, allowed))
      } catch (limitError) {
        setImageError(errorMessage(limitError))
        return
      }
    }
    setUploading(true)
    setImageError(null)
    try {
      const uploaded = await uploadStoreImages(filesToUpload, { storeId: storeId ?? '' })
      setForm((current) => ({
        ...current,
        imageUrls: [...current.imageUrls, ...uploaded.urls],
      }))
      const storedBytes = uploaded.bytes.reduce((total, bytes) => total + bytes, 0)
      showToast(
        t(uploaded.urls.length === 1 ? 'adminImageUploaded' : 'adminImagesUploaded', {
          count: uploaded.urls.length,
          size: formatImageSize(storedBytes),
        }),
      )
      if (skipped > 0) {
        setImageError(
          t(skipped === 1 ? 'adminImagesSkipped' : 'adminImagesSkippedPlural', {
            count: skipped,
            max: MAX_PRODUCT_IMAGES,
          }),
        )
      }
    } catch (uploadError) {
      const message = errorMessage(uploadError)
      setImageError(message)
      showToast(message, 'error')
    } finally {
      setUploading(false)
    }
  }

  const addManualUrl = () => {
    const url = manualUrl.trim()
    if (!url) {
      setManualUrlError(t('adminEnterImageUrl'))
      return
    }
    if (!isHttpImageUrl(url)) {
      setManualUrlError(t('adminValidImageUrl'))
      return
    }
    if (form.imageUrls.includes(url)) {
      setManualUrlError(t('adminImageAlreadyAdded'))
      return
    }
    if (form.imageUrls.length >= MAX_PRODUCT_IMAGES) {
      setManualUrlError(t('adminImageLimit', { count: MAX_PRODUCT_IMAGES }))
      return
    }
    setForm((current) => ({ ...current, imageUrls: [...current.imageUrls, url] }))
    setManualUrl('')
    setManualUrlError(undefined)
    setFieldErrors((current) => ({ ...current, imageUrls: undefined }))
    setImageError(null)
  }

  const handleLandingUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const validation = validateImageFile(file, imageMessages)
    if (validation) {
      setLandingImageError(validation)
      return
    }
    if (file.type !== 'image/png') {
      setLandingImageError(t('adminLandingPngOnly'))
      return
    }
    setLandingImageError(null)

    setUploadingLanding(true)
    try {
      const url = await uploadStoreImage(file, 'products', { preservePng: true, storeId: storeId ?? '' })
      setForm((current) => ({ ...current, landingImageUrl: url }))
      showToast(t('adminLandingPngAdded'))
    } catch (uploadError) {
      const message = errorMessage(uploadError)
      setLandingImageError(message)
      showToast(message, 'error')
    } finally {
      setUploadingLanding(false)
    }
  }

  const makeMainImage = (index: number) => {
    const images = [...form.imageUrls]
    const [selected] = images.splice(index, 1)
    setImages([selected, ...images])
  }

  const removeImage = (index: number) => {
    setImages(form.imageUrls.filter((_, imageIndex) => imageIndex !== index))
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    setLandingImageError(null)

    const nextErrors: Partial<Record<keyof ProductFormState, string>> = {}
    const name = form.name.trim()
    const description = form.description.trim()
    const imageUrls = form.imageUrls.map((url) => url.trim()).filter(Boolean)

    if (name.length < 1) nextErrors.name = t('adminEnterProductName')
    else if (name.length > 200) nextErrors.name = t('adminNameTooLong')

    if (description.length > 5000) {
      nextErrors.description = t('adminDescriptionTooLong')
    }

    const price = parseNonNegativeInteger(form.price, t('adminPrice'), integerMessages)
    if (price.value === null) {
      nextErrors.price = price.error || t('adminEnterPrice')
    } else if (price.value > 1000000) {
      nextErrors.price = t('adminPriceTooBig')
    }

    const oldPriceRaw = form.oldPrice.trim()
    let oldPriceValue: number | null = null
    if (oldPriceRaw) {
      const oldPrice = parseNonNegativeInteger(form.oldPrice, t('adminOldPrice'), integerMessages)
      if (oldPrice.value === null || oldPrice.value <= 0) {
        nextErrors.oldPrice = oldPrice.error || t('adminEnterOldPrice')
      } else if (oldPrice.value > 1000000) {
        nextErrors.oldPrice = t('adminOldPriceTooBig')
      } else if (price.value !== null && oldPrice.value <= price.value) {
        nextErrors.oldPrice = t('adminOldPriceHigher')
      } else {
        oldPriceValue = oldPrice.value
      }
    }

    const stock = parseNonNegativeInteger(form.stock, t('adminStock'), integerMessages)
    if (stock.value === null) {
      nextErrors.stock = stock.error || t('adminEnterStock')
    } else if (stock.value > 1000000) {
      nextErrors.stock = t('adminStockTooBig')
    }

    if (imageUrls.length > MAX_PRODUCT_IMAGES) {
      nextErrors.imageUrls = t('adminImageLimit', { count: MAX_PRODUCT_IMAGES })
    } else if (imageUrls.some((url) => !isHttpImageUrl(url))) {
      nextErrors.imageUrls = t('adminInvalidImageUrls')
    }

    const normalizedTiers: PriceTier[] = []
    for (const row of form.tiers) {
      const q = row.quantity.trim()
      const tierTotal = row.total.trim()
      if (!q && !tierTotal) continue
      if (!/^\d+$/.test(q) || !/^\d+$/.test(tierTotal)) {
        nextErrors.price = nextErrors.price || t('adminOfferNumbers')
        continue
      }
      normalizedTiers.push({ quantity: Number(q), total_dzd: Number(tierTotal) })
    }
    const tierError = validatePriceTiers(price.value ?? 0, normalizedTiers, tierMessages)
    if (tierError) nextErrors.price = nextErrors.price || tierError

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    setSaving(true)
    if (store && storeId) {
      try {
        const usage = await fetchStoreUsage(storeId)
        const current = data?.product
        const currentImages = current
          ? new Set([
              ...(Array.isArray(current.image_urls) ? current.image_urls : []),
              ...(current.image_url ? [current.image_url] : []),
              ...(current.landing_image_url ? [current.landing_image_url] : []),
            ]).size
          : 0
        const nextActive = usage.activeProducts
          + (form.isActive && !(current?.is_active) ? 1 : 0)
          - (!form.isActive && current?.is_active ? 1 : 0)
        const nextImages = usage.images - currentImages
          + new Set([...imageUrls, ...(form.landingImageUrl.trim() ? [form.landingImageUrl.trim()] : [])]).size

        if (nextActive > store.max_products) {
          setFormError(t('adminProductPlanLimit', { count: store.max_products }))
          return
        }
        if (nextImages > store.max_images) {
          setFormError(t('adminProductImagesPlanLimit', { count: store.max_images }))
          return
        }
      } catch (limitError) {
        setFormError(errorMessage(limitError))
        return
      }
    }

    const landingImageUrl = form.landingImageUrl.trim()
    if (landingImageUrl && !isHttpImageUrl(landingImageUrl)) {
      setLandingImageError(t('adminEnterLandingPngUrl'))
      setSaving(false)
      return
    }
    if (landingImageUrl && !isPngImageUrl(landingImageUrl)) {
      setLandingImageError(t('adminLandingPngUrl'))
      setSaving(false)
      return
    }

    const payload = {
      store_id: storeId ?? '',
      name,
      description,
      price_dzd: price.value as number,
      old_price_dzd: oldPriceValue,
      stock_quantity: stock.value as number,
      category_id: form.categoryId || null,
      image_url: imageUrls[0] || null,
      image_urls: imageUrls,
      landing_image_url: landingImageUrl || null,
      is_active: form.isActive,
      price_tiers: normalizedTiers,
    }

    const result = isNew
      ? await supabase.from('products').insert(payload).select('id').single()
      : await supabase
          .from('products')
          .update(payload)
          .eq('id', productId)
          .select('id')
          .single()

    setSaving(false)

    if (result.error) {
      const message = databaseErrorMessage(result.error.message)
      setFormError(message)
      showToast(message, 'error')
      return
    }

    const keptImages = new Set([...imageUrls, landingImageUrl].filter(Boolean))
    const removedImages = originalImagesRef.current.filter((url) => !keptImages.has(url))
    if (storeId && removedImages.length > 0) {
      void deleteUnreferencedImages(storeId, removedImages).catch((cleanupError: unknown) => {
        console.warn('Could not remove the unused product images.', cleanupError)
      })
    }

    showToast(isNew ? t('adminProductCreated') : t('adminProductSaved'))
    navigate('/admin/products')
  }

  if (loading && !data) {
    return (
      <div>
        <Skeleton className="h-8 w-56 rounded-lg bg-frost" />
        <div className="mt-6 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <Skeleton className="h-96 rounded-xl bg-frost" />
          <Skeleton className="h-72 rounded-xl bg-frost" />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div>
        <Alert tone="error" title={t('adminProductLoadError')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              {t('adminTryAgain')}
            </Button>
          </div>
        </Alert>
      </div>
    )
  }

  if (!isNew && data && !data.product) {
    return (
      <EmptyState
        icon={<PackageIcon className="h-5 w-5" />}
        title={t('adminProductNotFound')}
        description={t('adminProductNotFoundHint')}
        action={
          <Link
            to="/admin/products"
            className={buttonStyles({ variant: 'admin', shape: 'rounded', size: 'sm' })}
          >
            {t('adminBackToProducts')}
          </Link>
        }
        className="border-edge bg-paper py-16"
      />
    )
  }

  if (!initialized) {
    return (
      <div>
        <Skeleton className="h-8 w-56 rounded-lg bg-frost" />
        <div className="mt-6 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <Skeleton className="h-96 rounded-xl bg-frost" />
          <Skeleton className="h-72 rounded-xl bg-frost" />
        </div>
      </div>
    )
  }

  return (
    <div>
      <Link
        to="/admin/products"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-navy"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        {t('adminBackToProducts')}
      </Link>

      <PageHeader
        eyebrow={isNew ? t('adminNewProduct') : t('adminEditProduct')}
        title={isNew ? t('adminAddProductTask') : form.name || t('adminEditProduct')}
        description={t('adminProductEditorDesc')}
      />

      <form onSubmit={handleSubmit} noValidate className="mt-6 grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <h2 className="font-display text-lg font-semibold text-navy">
              {t('adminProductDetails')}
            </h2>
            <div className="mt-4 space-y-4">
              <Input
                variant="admin"
                label={t('adminProductName')}
                required
                maxLength={200}
                value={form.name}
                onChange={(event) => setField('name', event.target.value)}
                error={fieldErrors.name}
                placeholder={t('adminProductNamePlaceholder')}
              />
              <Textarea
                variant="admin"
                label={t('adminDescription')}
                value={form.description}
                onChange={(event) => setField('description', event.target.value)}
                error={fieldErrors.description}
                hint={t('adminDescriptionCharsHint', { count: form.description.length })}
                placeholder={t('adminDescriptionPlaceholder')}
                rows={7}
              />
            </div>
          </section>

          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">

            <div className="flex flex-wrap items-start justify-between gap-2">

              <div>

                <h2 className="font-display text-lg font-semibold text-navy">

                  {t('adminLandingHeroTitle')}

                </h2>

                <p className="mt-1 text-xs leading-5 text-steel">
                  {t('adminLandingHeroHint')}
                </p>

              </div>

              {form.landingImageUrl ? <span className="rounded-full border border-edge bg-frost/40 px-2.5 py-1 text-[0.68rem] font-semibold text-steel">{t('adminPngHero')}</span> : <span className="rounded-full border border-edge bg-frost/40 px-2.5 py-1 text-[0.68rem] font-semibold text-steel">{t('adminOptional')}</span>}

            </div>



            {landingImageError && (

              <Alert tone={landingImageError.startsWith('Tip:') ? 'warning' : 'error'} className="mt-3 text-xs">

                {landingImageError}

              </Alert>

            )}



            <input ref={landingFileInputRef} type="file" accept="image/png" className="hidden" onChange={handleLandingUpload} />



            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start">

              <div className="relative aspect-square w-full max-w-[220px] overflow-hidden rounded-2xl border border-edge bg-[linear-gradient(180deg,rgba(255,255,255,0.9),rgba(223,238,251,0.45))]">

                {form.landingImageUrl ? (

                  <img src={form.landingImageUrl} alt={t('adminHeroPreview')} className="h-full w-full object-contain p-4" />

                ) : (

                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-steel/70">

                    <ImageIcon className="h-8 w-8" />

                    <span className="text-[0.68rem] font-semibold uppercase tracking-wide">{t('adminNoHeroImage')}</span>

                  </div>

                )}

              </div>

              <div className="min-w-0 flex-1 space-y-3">

                <div className="flex flex-wrap gap-2">

                  <Button type="button" variant="admin-secondary" shape="rounded" size="sm" loading={uploadingLanding} onClick={() => landingFileInputRef.current?.click()}>

                    <UploadIcon className="h-4 w-4" />

                    {form.landingImageUrl ? t('adminReplaceHeroImage') : t('adminUploadHeroImage')}

                  </Button>

                  {form.landingImageUrl && (

                    <Button type="button" variant="admin-secondary" shape="rounded" size="sm" onClick={() => { setForm((c) => ({ ...c, landingImageUrl: '' })); setLandingImageError(null) }}>

                      {t('adminRemove')}

                    </Button>

                  )}

                </div>

                <Input variant="admin" label={t('adminOrHeroImageUrl')} type="url" value={form.landingImageUrl} onChange={(event) => { setField('landingImageUrl', event.target.value); setLandingImageError(null) }} placeholder="https://.../product-hero.png" hint={t('adminHeroImageHint')} />

              </div>

            </div>

          </section>


          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-navy">
                  {t('adminProductImages')}
                </h2>
                <p className="mt-1 text-xs leading-5 text-steel">
                  {t('adminProductImagesHint', { count: MAX_PRODUCT_IMAGES })}
                </p>
              </div>
              <span className="rounded-full border border-edge bg-frost/40 px-2.5 py-1 text-[0.68rem] font-semibold text-steel">
                {form.imageUrls.length}/{MAX_PRODUCT_IMAGES}
              </span>
            </div>

            {fieldErrors.imageUrls && (
              <Alert tone="error" className="mt-3 text-xs">
                {fieldErrors.imageUrls}
              </Alert>
            )}
            {imageError && (
              <Alert tone="error" className="mt-3 text-xs">
                {imageError}
              </Alert>
            )}

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => {
                const files = event.target.files ? Array.from(event.target.files) : []
                event.target.value = ''
                void handleFiles(files)
              }}
            />

            <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
              {form.imageUrls.map((url, index) => (
                <div
                  key={`${url}-${index}`}
                  className="group relative aspect-square overflow-hidden rounded-xl border border-edge bg-frost/30"
                >
                  <img
                    src={url}
                    alt={t('adminProductImageAlt', { count: index + 1 })}
                    className="h-full w-full object-cover"
                  />
                  {index === 0 && (
                    <span className="absolute start-2 top-2 rounded-full bg-navy/80 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-ice">
                      {t('adminMainImage')}
                    </span>
                  )}
                  <div className="absolute inset-x-1.5 bottom-1.5 flex justify-end gap-1.5 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    {index > 0 && (
                      <button
                        type="button"
                        onClick={() => makeMainImage(index)}
                        aria-label={t('adminMakeMainImageShort')}
                        title={t('adminMakeMainImageShort')}
                        className="rounded-md bg-paper/95 p-1.5 text-navy shadow-sm hover:bg-frost focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                      >
                        <CheckIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      aria-label={t('adminRemoveImageShort')}
                      title={t('adminRemoveImageShort')}
                      className="rounded-md bg-paper/95 p-1.5 text-danger shadow-sm hover:bg-frost focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              {form.imageUrls.length < MAX_PRODUCT_IMAGES && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-edge bg-frost/20 text-steel transition-colors hover:border-brand/40 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                  <UploadIcon className="h-6 w-6" />
                  <span className="text-[0.68rem] font-semibold uppercase tracking-wide">
                    {uploading ? t('adminProcessing') : t('adminAddImages')}
                  </span>
                </button>
              )}
            </div>

            {form.imageUrls.length === 0 && (
              <p className="mt-3 text-xs text-steel">
                {t('adminNoProductImages')}
              </p>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <Input
                  variant="admin"
                  label={t('adminOrAddImageUrl')}
                  type="url"
                  value={manualUrl}
                  onChange={(event) => {
                    setManualUrl(event.target.value)
                    setManualUrlError(undefined)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      addManualUrl()
                    }
                  }}
                  error={manualUrlError}
                  placeholder="https://…"
                />
              </div>
              <Button
                type="button"
                variant="admin-secondary"
                shape="rounded"
                size="sm"
                disabled={!manualUrl.trim()}
                onClick={addManualUrl}
              >
                {t('adminAddUrl')}
              </Button>
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <h2 className="font-display text-lg font-semibold text-navy">
              {t('adminPricingAndStock')}
            </h2>
            <div className="mt-4 space-y-4">
              <Input
                variant="admin"
                label={t('adminPriceDzd')}
                required
                type="number"
                inputMode="numeric"
                min={0}
                max={1000000}
                step={1}
                value={form.price}
                onChange={(event) => setField('price', event.target.value)}
                error={fieldErrors.price}
                hint={t('adminPriceHint')}
                placeholder="2500"
              />

              <div className="rounded-xl border border-edge bg-frost/20 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[0.8rem] font-semibold text-navy">{t('adminMultiBuyOffers')}</p>
                    <p className="mt-1 text-xs leading-5 text-steel">{t('adminMultiBuyHint')}</p>
                  </div>
                  <Button type="button" variant="admin-secondary" shape="rounded" size="sm" disabled={form.tiers.length >= 3} onClick={() => setForm((c) => ({ ...c, tiers: [...c.tiers, { quantity: '', total: '' }] }))}>
                    {t('adminAddOffer')}
                  </Button>
                </div>
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between rounded-lg border border-edge/70 bg-paper px-3 py-2 text-xs text-steel">
                    <span className="font-medium text-navy">{t('singleUnit')}</span>
                    <span>{form.price.trim() ? `${form.price.trim()} DZD` : t('adminBasePrice')}</span>
                  </div>
                  {form.tiers.map((tier, index) => {
                    const base = Number(form.price || 0)
                    const qty = Number(tier.quantity || 0)
                    const total = Number(tier.total || 0)
                    const savings = base > 0 && qty > 1 && total > 0 && total < base * qty ? Math.round(((base * qty - total) / (base * qty)) * 100) : null
                    return (
                      <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                        <Input variant="admin" label={index === 0 ? t('adminQuantity') : undefined} type="number" min={2} max={99} step={1} value={tier.quantity} onChange={(e) => {
                          const value = e.target.value
                          setForm((c) => ({ ...c, tiers: c.tiers.map((row, i) => i === index ? { ...row, quantity: value } : row) }))
                        }} placeholder="2" />
                        <div>
                          <Input variant="admin" label={index === 0 ? t('adminTotalDzd') : undefined} type="number" min={1} max={1000000} step={1} value={tier.total} onChange={(e) => {
                            const value = e.target.value
                            setForm((c) => ({ ...c, tiers: c.tiers.map((row, i) => i === index ? { ...row, total: value } : row) }))
                          }} placeholder="1800" />
                          {savings !== null && <p className="mt-1 text-[0.68rem] font-medium text-success">Save {savings}%</p>}
                        </div>
                        <Button type="button" variant="admin-secondary" shape="rounded" size="sm" onClick={() => setForm((c) => ({ ...c, tiers: c.tiers.filter((_, i) => i !== index) }))} aria-label={t('adminRemoveOffer')}>{t('adminRemove')}</Button>
                      </div>
                    )
                  })}
                </div>
              </div>
              <Input
                variant="admin"
                label={t('adminOldPrice')}
                type="number"
                inputMode="numeric"
                min={0}
                max={1000000}
                step={1}
                value={form.oldPrice}
                onChange={(event) => setField('oldPrice', event.target.value)}
                error={fieldErrors.oldPrice}
                hint={t('adminOldPriceHint')}
                placeholder="3200"
              />
              <Input
                variant="admin"
                label={t('adminStockQuantity')}
                required
                type="number"
                inputMode="numeric"
                min={0}
                max={1000000}
                step={1}
                value={form.stock}
                onChange={(event) => setField('stock', event.target.value)}
                error={fieldErrors.stock}
                hint={t('adminStockHint')}
              />
              <Select
                variant="admin"
                label={t('adminCategory')}
                value={form.categoryId}
                onChange={(event) => setField('categoryId', event.target.value)}
                hint={t('adminCategoryHint')}
              >
                <option value="">{t('adminNoCategory')}</option>
                {(data?.categories || []).map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </div>
          </section>

          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <h2 className="font-display text-lg font-semibold text-navy">
              {t('adminVisibility')}
            </h2>
            <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-lg border border-edge p-3 hover:bg-frost/40">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => setField('isActive', event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-brand"
              />
              <span>
                <span className="block text-sm font-semibold text-navy">
                  {t('adminVisibleStorefront')}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-steel">
                  {t('adminVisibilityHint')}
                </span>
              </span>
            </label>

            {formError && (
              <Alert tone="error" className="mt-4 text-xs">
                {formError}
              </Alert>
            )}

            <div className="mt-5 flex flex-col gap-2">
              <Button type="submit" variant="admin" shape="rounded" fullWidth loading={saving}>
                {saving ? t('adminSaving') : isNew ? t('adminCreateProduct') : t('adminSaveChanges')}
              </Button>
              <Link
                to="/admin/products"
                className={buttonStyles({
                  variant: 'admin-secondary',
                  shape: 'rounded',
                  fullWidth: true,
                })}
              >
                {t('adminCancel')}
              </Link>
            </div>
          </section>

          {data?.categories.length === 0 && (
            <p className="px-1 text-xs leading-5 text-steel">
              No categories exist yet. You can{' '}
              <Link to="/admin/categories" className="font-semibold text-brand hover:underline">
                {t('adminCreateOne')}
              </Link>{' '}
              {t('adminAndAssignAfter')}
            </p>
          )}
        </div>
      </form>
    </div>
  )
}
