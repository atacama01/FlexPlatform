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
import { normalizePriceTiers, validatePriceTiers, type PriceTier } from '../../lib/priceTiers'
import type { Category, Product } from '../../types/domain'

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

  useDocumentTitle(isNew ? 'New product' : data?.product?.name || 'Edit product')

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
      setImageError(`A product can have at most ${MAX_PRODUCT_IMAGES} images.`)
      return
    }

    const filesToUpload = selected.slice(0, available)
    const skipped = selected.length - filesToUpload.length
    if (store && storeId) {
      try {
        const usage = await fetchStoreUsage(storeId)
        const allowed = store.max_images - usage.images
        if (allowed <= 0) {
          setImageError(`This plan allows ${store.max_images} images. Upgrade the store plan to upload more.`)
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
        `${uploaded.urls.length} image${uploaded.urls.length === 1 ? '' : 's'} uploaded (${formatImageSize(storedBytes)} stored).`,
      )
      if (skipped > 0) {
        setImageError(
          `${skipped} image${skipped === 1 ? ' was' : 's were'} skipped: the limit is ${MAX_PRODUCT_IMAGES} per product.`,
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
      setManualUrlError('Enter an image URL.')
      return
    }
    if (!isHttpImageUrl(url)) {
      setManualUrlError('Enter a valid http(s) image URL.')
      return
    }
    if (form.imageUrls.includes(url)) {
      setManualUrlError('This image is already in the gallery.')
      return
    }
    if (form.imageUrls.length >= MAX_PRODUCT_IMAGES) {
      setManualUrlError(`A product can have at most ${MAX_PRODUCT_IMAGES} images.`)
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

    const validation = validateImageFile(file)
    if (validation) {
      setLandingImageError(validation)
      return
    }
    if (file.type !== 'image/png') {
      setLandingImageError('Landing hero must be a PNG file (1:1, transparent background).')
      return
    }
    setLandingImageError(null)

    setUploadingLanding(true)
    try {
      const url = await uploadStoreImage(file, 'products', { preservePng: true, storeId: storeId ?? '' })
      setForm((current) => ({ ...current, landingImageUrl: url }))
      showToast('Landing hero PNG added (transparency kept).')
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

    if (name.length < 1) nextErrors.name = 'Enter a product name.'
    else if (name.length > 200) nextErrors.name = 'Name must be 200 characters or fewer.'

    if (description.length > 5000) {
      nextErrors.description = 'Description must be 5000 characters or fewer.'
    }

    const price = parseNonNegativeInteger(form.price, 'Price')
    if (price.value === null) {
      nextErrors.price = price.error || 'Enter a price in whole dinars.'
    } else if (price.value > 1000000) {
      nextErrors.price = 'Price cannot exceed 1,000,000 DZD.'
    }

    const oldPriceRaw = form.oldPrice.trim()
    let oldPriceValue: number | null = null
    if (oldPriceRaw) {
      const oldPrice = parseNonNegativeInteger(form.oldPrice, 'Old price')
      if (oldPrice.value === null || oldPrice.value <= 0) {
        nextErrors.oldPrice = oldPrice.error || 'Enter a valid old price in whole dinars.'
      } else if (oldPrice.value > 1000000) {
        nextErrors.oldPrice = 'Old price cannot exceed 1,000,000 DZD.'
      } else if (price.value !== null && oldPrice.value <= price.value) {
        nextErrors.oldPrice = 'Old price must be higher than the current price.'
      } else {
        oldPriceValue = oldPrice.value
      }
    }

    const stock = parseNonNegativeInteger(form.stock, 'Stock')
    if (stock.value === null) {
      nextErrors.stock = stock.error || 'Enter the available stock.'
    } else if (stock.value > 1000000) {
      nextErrors.stock = 'Stock cannot exceed 1,000,000 units.'
    }

    if (imageUrls.length > MAX_PRODUCT_IMAGES) {
      nextErrors.imageUrls = `A product can have at most ${MAX_PRODUCT_IMAGES} images.`
    } else if (imageUrls.some((url) => !isHttpImageUrl(url))) {
      nextErrors.imageUrls = 'One or more image URLs are invalid. Use http(s) links.'
    }

    const normalizedTiers: PriceTier[] = []
    for (const row of form.tiers) {
      const q = row.quantity.trim()
      const t = row.total.trim()
      if (!q && !t) continue
      if (!/^\d+$/.test(q) || !/^\d+$/.test(t)) {
        nextErrors.price = nextErrors.price || 'Offer quantity and total must be whole numbers.'
        continue
      }
      normalizedTiers.push({ quantity: Number(q), total_dzd: Number(t) })
    }
    const tierError = validatePriceTiers(price.value ?? 0, normalizedTiers)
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
          setFormError(`This plan allows ${store.max_products} active products. Upgrade the store plan to add more.`)
          return
        }
        if (nextImages > store.max_images) {
          setFormError(`This plan allows ${store.max_images} product images. Remove images or upgrade the store plan.`)
          return
        }
      } catch (limitError) {
        setFormError(errorMessage(limitError))
        return
      }
    }

    const landingImageUrl = form.landingImageUrl.trim()
    if (landingImageUrl && !isHttpImageUrl(landingImageUrl)) {
      setLandingImageError('Enter a valid http(s) PNG image URL.')
      setSaving(false)
      return
    }
    if (landingImageUrl && !isPngImageUrl(landingImageUrl)) {
      setLandingImageError('Landing hero must be a PNG image (.png) for a transparent floating look.')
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

    showToast(isNew ? 'Product created.' : 'Product saved.')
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
        <Alert tone="error" title="The product could not be loaded">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              Try again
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
        title="Product not found"
        description="This product may have been deleted. Return to the product list to continue."
        action={
          <Link
            to="/admin/products"
            className={buttonStyles({ variant: 'admin', shape: 'rounded', size: 'sm' })}
          >
            Back to products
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
        Back to products
      </Link>

      <PageHeader
        eyebrow={isNew ? 'New product' : 'Edit product'}
        title={isNew ? 'Add a product' : form.name || 'Edit product'}
        description="Only visible products with stock can be added to a cart and ordered."
      />

      <form onSubmit={handleSubmit} noValidate className="mt-6 grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <h2 className="font-display text-lg font-semibold text-navy">
              Product details
            </h2>
            <div className="mt-4 space-y-4">
              <Input
                variant="admin"
                label="Product name"
                required
                maxLength={200}
                value={form.name}
                onChange={(event) => setField('name', event.target.value)}
                error={fieldErrors.name}
                placeholder="For example: Handwoven cotton scarf"
              />
              <Textarea
                variant="admin"
                label="Description"
                value={form.description}
                onChange={(event) => setField('description', event.target.value)}
                error={fieldErrors.description}
                hint={`${form.description.length}/5000 characters. Line breaks are preserved on the product page.`}
                placeholder="Materials, size, colour, and anything the customer should know."
                rows={7}
              />
            </div>
          </section>

          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">

            <div className="flex flex-wrap items-start justify-between gap-2">

              <div>

                <h2 className="font-display text-lg font-semibold text-navy">

                  Landing hero image (animated page)

                </h2>

                <p className="mt-1 text-xs leading-5 text-steel">

                  Required for the animated hero: <span className="font-semibold text-navy">PNG only</span>, <span className="font-semibold text-navy">1:1</span>, transparent background, product centered (1500×1500+ recommended). This keeps the product floating with no frame. If empty, the landing page shows the product name only.

                </p>

              </div>

              {form.landingImageUrl ? <span className="rounded-full border border-edge bg-frost/40 px-2.5 py-1 text-[0.68rem] font-semibold text-steel">PNG hero</span> : <span className="rounded-full border border-edge bg-frost/40 px-2.5 py-1 text-[0.68rem] font-semibold text-steel">Optional</span>}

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

                  <img src={form.landingImageUrl} alt="Landing hero preview" className="h-full w-full object-contain p-4" />

                ) : (

                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-steel/70">

                    <ImageIcon className="h-8 w-8" />

                    <span className="text-[0.68rem] font-semibold uppercase tracking-wide">No hero image</span>

                  </div>

                )}

              </div>

              <div className="min-w-0 flex-1 space-y-3">

                <div className="flex flex-wrap gap-2">

                  <Button type="button" variant="admin-secondary" shape="rounded" size="sm" loading={uploadingLanding} onClick={() => landingFileInputRef.current?.click()}>

                    <UploadIcon className="h-4 w-4" />

                    {form.landingImageUrl ? 'Replace hero image' : 'Upload hero image'}

                  </Button>

                  {form.landingImageUrl && (

                    <Button type="button" variant="admin-secondary" shape="rounded" size="sm" onClick={() => { setForm((c) => ({ ...c, landingImageUrl: '' })); setLandingImageError(null) }}>

                      Remove

                    </Button>

                  )}

                </div>

                <Input variant="admin" label="Or hero image URL" type="url" value={form.landingImageUrl} onChange={(event) => { setField('landingImageUrl', event.target.value); setLandingImageError(null) }} placeholder="https://.../product-hero.png" hint="Use a direct PNG URL (.png) for a transparent floating hero." />

              </div>

            </div>

          </section>


          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-navy">
                  Product images
                </h2>
                <p className="mt-1 text-xs leading-5 text-steel">
                  Up to {MAX_PRODUCT_IMAGES} images. Originals up to 20 MB; stored
                  as WebP/JPEG at up to 2000 px, usually under 2 MB. The first
                  image is used on cards and order summaries.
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
                    alt={`Product image ${index + 1}`}
                    className="h-full w-full object-cover"
                  />
                  {index === 0 && (
                    <span className="absolute start-2 top-2 rounded-full bg-navy/80 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-ice">
                      Main
                    </span>
                  )}
                  <div className="absolute inset-x-1.5 bottom-1.5 flex justify-end gap-1.5 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    {index > 0 && (
                      <button
                        type="button"
                        onClick={() => makeMainImage(index)}
                        aria-label={`Make image ${index + 1} the main image`}
                        title="Make main image"
                        className="rounded-md bg-paper/95 p-1.5 text-navy shadow-sm hover:bg-frost focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                      >
                        <CheckIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      aria-label={`Remove image ${index + 1}`}
                      title="Remove image"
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
                    {uploading ? 'Processing…' : 'Add images'}
                  </span>
                </button>
              )}
            </div>

            {form.imageUrls.length === 0 && (
              <p className="mt-3 text-xs text-steel">
                No images yet. Upload files or add a URL below.
              </p>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <Input
                  variant="admin"
                  label="Or add an image URL"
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
                Add URL
              </Button>
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
            <h2 className="font-display text-lg font-semibold text-navy">
              Pricing and stock
            </h2>
            <div className="mt-4 space-y-4">
              <Input
                variant="admin"
                label="Price (DZD)"
                required
                type="number"
                inputMode="numeric"
                min={0}
                max={1000000}
                step={1}
                value={form.price}
                onChange={(event) => setField('price', event.target.value)}
                error={fieldErrors.price}
                hint="Whole dinars only. This is the 1-unit price."
                placeholder="2500"
              />

              <div className="rounded-xl border border-edge bg-frost/20 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[0.8rem] font-semibold text-navy">Multi-buy offers (optional)</p>
                    <p className="mt-1 text-xs leading-5 text-steel">Set up to 3 offers for 2+ units (e.g. 2 for 1800). The 1-unit price stays the base price above.</p>
                  </div>
                  <Button type="button" variant="admin-secondary" shape="rounded" size="sm" disabled={form.tiers.length >= 3} onClick={() => setForm((c) => ({ ...c, tiers: [...c.tiers, { quantity: '', total: '' }] }))}>
                    Add offer
                  </Button>
                </div>
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between rounded-lg border border-edge/70 bg-paper px-3 py-2 text-xs text-steel">
                    <span className="font-medium text-navy">1 unit</span>
                    <span>{form.price.trim() ? `${form.price.trim()} DZD` : 'Base price'}</span>
                  </div>
                  {form.tiers.map((tier, index) => {
                    const base = Number(form.price || 0)
                    const qty = Number(tier.quantity || 0)
                    const total = Number(tier.total || 0)
                    const savings = base > 0 && qty > 1 && total > 0 && total < base * qty ? Math.round(((base * qty - total) / (base * qty)) * 100) : null
                    return (
                      <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                        <Input variant="admin" label={index === 0 ? 'Quantity' : undefined} type="number" min={2} max={99} step={1} value={tier.quantity} onChange={(e) => {
                          const value = e.target.value
                          setForm((c) => ({ ...c, tiers: c.tiers.map((row, i) => i === index ? { ...row, quantity: value } : row) }))
                        }} placeholder="2" />
                        <div>
                          <Input variant="admin" label={index === 0 ? 'Total (DZD)' : undefined} type="number" min={1} max={1000000} step={1} value={tier.total} onChange={(e) => {
                            const value = e.target.value
                            setForm((c) => ({ ...c, tiers: c.tiers.map((row, i) => i === index ? { ...row, total: value } : row) }))
                          }} placeholder="1800" />
                          {savings !== null && <p className="mt-1 text-[0.68rem] font-medium text-success">Save {savings}%</p>}
                        </div>
                        <Button type="button" variant="admin-secondary" shape="rounded" size="sm" onClick={() => setForm((c) => ({ ...c, tiers: c.tiers.filter((_, i) => i !== index) }))} aria-label="Remove offer">Remove</Button>
                      </div>
                    )
                  })}
                </div>
              </div>
              <Input
                variant="admin"
                label="Old price (DZD, optional)"
                type="number"
                inputMode="numeric"
                min={0}
                max={1000000}
                step={1}
                value={form.oldPrice}
                onChange={(event) => setField('oldPrice', event.target.value)}
                error={fieldErrors.oldPrice}
                hint="Set a higher original price to show a discount (old price scratched, new price shown). Leave empty for no discount."
                placeholder="3200"
              />
              <Input
                variant="admin"
                label="Stock quantity"
                required
                type="number"
                inputMode="numeric"
                min={0}
                max={1000000}
                step={1}
                value={form.stock}
                onChange={(event) => setField('stock', event.target.value)}
                error={fieldErrors.stock}
                hint="Stock is reserved when an order is placed."
              />
              <Select
                variant="admin"
                label="Category"
                value={form.categoryId}
                onChange={(event) => setField('categoryId', event.target.value)}
                hint="Optional. Categories are managed separately."
              >
                <option value="">No category</option>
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
              Visibility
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
                  Visible in the storefront
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-steel">
                  Hidden products keep their stock and order history but cannot be
                  browsed or ordered.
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
                {saving ? 'Saving…' : isNew ? 'Create product' : 'Save changes'}
              </Button>
              <Link
                to="/admin/products"
                className={buttonStyles({
                  variant: 'admin-secondary',
                  shape: 'rounded',
                  fullWidth: true,
                })}
              >
                Cancel
              </Link>
            </div>
          </section>

          {data?.categories.length === 0 && (
            <p className="px-1 text-xs leading-5 text-steel">
              No categories exist yet. You can{' '}
              <Link to="/admin/categories" className="font-semibold text-brand hover:underline">
                create one
              </Link>{' '}
              and assign it afterwards.
            </p>
          )}
        </div>
      </form>
    </div>
  )
}
